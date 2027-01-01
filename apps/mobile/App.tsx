import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./src/lib/supabase";
import { VoiceAssistant } from "./src/components/voice-assistant";
import { MobileApprovalsInbox } from "./src/components/approvals-inbox";
import { StorefrontManager } from "./src/components/storefront-manager";
import { TradeNetwork } from "./src/components/trade-network";
import { CashBookCard } from "./src/components/cash-book";
import { ShopLoopMobile } from "./src/components/shop-loop";
import { AppLauncher, InnerAppBar, MOBILE_APPS, TalkHero, type MobileAppId } from "./src/components/app-launcher";
import { ActionButton, Badge, BrandMark, BrandLogo, EmptyState, Field, PageScroll, Panel, SectionTitle, StatCard, palette } from "./src/components/ui";
import * as Speech from "expo-speech";
import { dateKeyInZone, formatMoney, resolveCurrency, startOfWeekKey, summarizeCashBook, type CashBookKind } from "../../src/lib/cash-book/totals";
import { buildDailySpokenSummary } from "../../src/lib/cash-book/daily-summary";
import { toSpokenText } from "../../src/lib/speech/to-spoken-text";
import { PLAN_CATALOG } from "../../src/lib/plans/catalog";
import { friendlyError } from "../../src/lib/copy/friendly-error";

type Tab = "home" | "today" | "money" | "stock" | "orders" | "customers" | "talk" | "approvals" | "storefront" | "riders" | "suppliers" | "supplies" | "plans" | "trade" | "settings";
type Workspace = { id:string; name:string; slug:string; country_code:string; default_currency:string; role:string };
type Product = { id:string; name:string; sku:string; category:string|null; unit:string; selling_price:number; reorder_level:number };
type Customer = { id:string; name:string; business_name:string|null; phone:string|null; email:string|null };
type Order = { id:string; order_number:string; customer_id:string|null; status:string; payment_status:string; total_amount:number; currency:string; created_at:string; has_cash_book_entry?:boolean; paid_amount?:number; refunded_amount?:number; outstanding_amount?:number; refundable_amount?:number; payment_ledger_available?:boolean };
const uid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r=Math.floor(Math.random()*16); return (c==="x"?r:(r&3)|8).toString(16); });
const money = (n:number,c="UGX") => formatMoney(Number(n)||0, resolveCurrency(c));
const dateLabel = (s:string) => { const d=new Date(s); return Number.isNaN(d.getTime())?"Recently":d.toLocaleDateString("en-UG",{day:"numeric",month:"short"}); };
const canWrite = (role:string) => ["owner","admin","manager","staff"].includes(role);
const canManage = (role:string) => ["owner","admin","manager"].includes(role);

async function ensureMobileProfile(user: { id: string; user_metadata?: Record<string, unknown> | null }): Promise<void> {
  const displayName = [
    user.user_metadata?.display_name,
    user.user_metadata?.full_name,
    user.user_metadata?.name,
  ].find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() ?? "";

  const profile: { id: string; display_name?: string } = { id: user.id };
  // Do not replace an existing profile name with null when older accounts
  // have no display_name in their Supabase auth metadata.
  if (displayName) profile.display_name = displayName;

  const { error } = await supabase.from("profiles").upsert(
    profile,
    { onConflict: "id" },
  );

  if (error) throw error;
}

function AuthScreen() {
  const [mode,setMode]=useState<"login"|"signup">("signup");
  const [name,setName]=useState(""); const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [needsResend,setNeedsResend]=useState(false);
  const normalizedEmail=()=>email.trim().toLowerCase();
  const validEmail=()=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail());
  const resendConfirmation=async()=>{
    if(!validEmail()) { setMessage("Enter the email address you used to create your account."); return; }
    setBusy(true);
    try {
      const {error}=await supabase.auth.resend({type:"signup",email:normalizedEmail(),options:{emailRedirectTo:"xiav://auth/callback"}});
      if(error) {
        const code=typeof error.code==="string"?error.code:"";
        setMessage(code==="over_email_send_rate_limit"
          ?"Too many confirmation emails were requested. Wait a little, then try again."
          :"XiAV could not resend the confirmation email. Check the address and try again.");
      } else {
        setNeedsResend(false);
        setMessage("A new confirmation link has been sent. Check your inbox and spam folder.");
      }
    } catch {
      setMessage("XiAV could not resend the confirmation email. Check your connection and try again.");
    } finally { setBusy(false); }
  };
  const submit=async()=>{
    setMessage("");
    setNeedsResend(false);
    if(!validEmail()) return setMessage("Enter a valid email address.");
    if(password.length<8) return setMessage("Your password must contain at least 8 characters.");
    if(mode==="signup"&&name.trim().length<2) return setMessage("Enter your name.");
    setBusy(true);
    try {
      if(mode==="login") {
        const {error}=await supabase.auth.signInWithPassword({email:normalizedEmail(),password});
        if(error) {
          console.error("[XiAV sign in]", error.name);
          if(error.code==="email_not_confirmed") {
            setNeedsResend(true);
            setMessage("Please confirm your email before signing in. We can send the confirmation link again.");
          } else {
            setMessage("We could not sign you in. Check your email and password, then try again.");
          }
        }
      } else {
        const {data,error}=await supabase.auth.signUp({email:normalizedEmail(),password,options:{data:{display_name:name.trim()},emailRedirectTo:"xiav://auth/callback"}});
        if(error) {
          console.error("[XiAV sign up]", error.name);
          if(error.code==="over_email_send_rate_limit") {
            setMessage("Too many confirmation emails were requested. Wait a little, then try again.");
          } else if(error.code==="weak_password") {
            setMessage("Choose a stronger password and try again.");
          } else {
            setMessage("We could not create your account. Check your details and try again.");
          }
        } else if(data.user && Array.isArray(data.user.identities) && data.user.identities.length===0) {
          setMode("login");
          setMessage("An account may already exist for this email. Try signing in instead.");
        } else if(!data.session) {
          setMessage("Account created. Check your inbox and spam folder to confirm your email, then return to XiAV and sign in.");
        }
      }
    } catch {
      setMessage("XiAV could not complete that request. Check your connection and try again.");
    } finally {setBusy(false);}
  };
  const continueWithGoogle=async()=>{
    if(busy)return;
    setMessage("");
    setNeedsResend(false);
    setBusy(true);
    try{
      const {data,error}=await supabase.auth.signInWithOAuth({
        provider:"google",
        options:{
          redirectTo:"xiav://auth/callback",
          skipBrowserRedirect:true,
          queryParams:{prompt:"select_account"}
        }
      });
      if(error)throw error;
      if(!data.url)throw new Error("Google sign-in URL was not returned.");
      await Linking.openURL(data.url);
    }catch(error){
      console.error("[XiAV Google sign-in]",error instanceof Error?error.name:"UnknownError");
      setMessage("Google sign-in could not start. Check your connection and try again.");
    }finally{
      setBusy(false);
    }
  };
  return <SafeAreaView style={s.auth}>
    <StatusBar barStyle="light-content"/>
    <ScrollView contentContainerStyle={s.authScroll} keyboardShouldPersistTaps="handled">
      <View style={s.authHero}><BrandLogo width={220}/><Badge tone="green">YOUR BUSINESS, CONNECTED</Badge>
        <Text style={s.authHeadline}>Clarity for today.{"\n"}A stronger business tomorrow.</Text>
        <Text style={s.authIntro}>See money in, money out and what you kept. Built for African shops, even if you have never kept books.</Text>
      </View>
      <Panel style={s.authPanel}>
        <Text style={s.authTitle}>{mode==="login"?"Welcome back":"Create your XiAV account"}</Text>
        <Text style={s.muted}>{mode==="login"?"Sign in to continue to your shop.":"Start with one account. Then write your business name."}</Text>
        <Pressable disabled={busy} onPress={continueWithGoogle} style={({pressed})=>[s.googleButton,pressed&&!busy&&s.googleButtonPressed,busy&&s.googleButtonDisabled]}>
          <Text style={s.googleMark}>G</Text>
          <Text style={s.googleButtonText}>{busy?"Connecting to Google…":"Continue with Google"}</Text>
        </Pressable>
        <Text style={s.authDivider}>OR CONTINUE WITH EMAIL</Text>
        {mode==="signup"?<Field label="YOUR NAME" value={name} onChangeText={setName} placeholder="Your name"/>:null}
        <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none"/>
        <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none"/>
        {message?<Text style={s.message}>{message}</Text>:null}
        {needsResend?<ActionButton title="Resend confirmation email" onPress={()=>void resendConfirmation()} loading={busy} variant="secondary"/>:null}
        <ActionButton title={mode==="login"?"Sign in to XiAV":"Create account"} onPress={submit} loading={busy}/>
        <Pressable onPress={()=>{setMode(mode==="login"?"signup":"login");setMessage("");setNeedsResend(false);}} style={s.switchAuth}>
          <Text style={s.muted}>{mode==="login"?"New to XiAV? ":"Already have an account? "}<Text style={{color:palette.cyan,fontWeight:"800"}}>{mode==="login"?"Create an account":"Sign in"}</Text></Text>
        </Pressable>
      </Panel>
      <Text style={s.footer}>INTELLIGENCE • INNOVATION • IMPACT  ·  AFRICA | AND BEYOND</Text>
    </ScrollView>
  </SafeAreaView>;
}

function FormModal({visible,title,subtitle,onClose,children}:{visible:boolean;title:string;subtitle?:string;onClose:()=>void;children:React.ReactNode}) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={s.backdrop}><KeyboardAvoidingView style={s.modalKeyboard} behavior={Platform.OS==="ios"?"padding":undefined}>
      <View style={s.modal}>
        <View style={s.modalHeader}><View style={{flex:1}}><Text style={s.modalTitle}>{title}</Text>{subtitle?<Text style={s.muted}>{subtitle}</Text>:null}</View>
          <Pressable onPress={onClose}><Text style={s.close}>×</Text></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12,paddingBottom:15}}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

export default function App() {
  const [session,setSession]=useState<Session|null>(null); const [ready,setReady]=useState(false);
  const [tab,setTab]=useState<Tab>("home"); const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [pendingApprovals,setPendingApprovals]=useState<Array<{id:string;title:string}>>([]);
  const [approvalsKnown,setApprovalsKnown]=useState(false);
  const [newOrders,setNewOrders]=useState<number|null>(null);
  const [workspace,setWorkspace]=useState<Workspace|null>(null); const [workspaceLoading,setWorkspaceLoading]=useState(false);
  const [loading,setLoading]=useState(false); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState("");
  const [products,setProducts]=useState<Product[]>([]); const [customers,setCustomers]=useState<Customer[]>([]);
  const [orders,setOrders]=useState<Order[]>([]); const [stock,setStock]=useState<Record<string,number>>({});
  const [cashEntries,setCashEntries]=useState<Array<{id:string;kind:CashBookKind;amount:number;currency:string;description:string;category:string|null;occurred_on:string;receipt_status?:"recorded"|"reversed";order_id?:string|null}>>([]);
  const [cashUnavailable,setCashUnavailable]=useState(false);
  const [setupSell,setSetupSell]=useState("");
  const [query,setQuery]=useState(""); const [switcher,setSwitcher]=useState(false); const [workspaceModal,setWorkspaceModal]=useState(false);
  const [productModal,setProductModal]=useState(false); const [customerModal,setCustomerModal]=useState(false);
  const [receiptModal,setReceiptModal]=useState(false); const [orderModal,setOrderModal]=useState(false);
  const [paymentModal,setPaymentModal]=useState(false);
  const [paymentOrder,setPaymentOrder]=useState<Order|null>(null);
  const [paymentMovement,setPaymentMovement]=useState<"payment"|"refund">("payment");
  const [paymentAmount,setPaymentAmount]=useState("");
  const [paymentMethod,setPaymentMethod]=useState<"cash"|"mobile_money"|"bank_transfer"|"card"|"other">("cash");
  const [paymentReference,setPaymentReference]=useState("");
  const [paymentRequestKey,setPaymentRequestKey]=useState("");
  const [workspaceName,setWorkspaceName]=useState(""); const [pName,setPName]=useState(""); const [pSku,setPSku]=useState("");
  const [pCategory,setPCategory]=useState(""); const [pUnit,setPUnit]=useState("piece"); const [pPrice,setPPrice]=useState(""); const [pCost,setPCost]=useState("");
  const [pReorder,setPReorder]=useState("0"); const [pOpening,setPOpening]=useState("0");
  const [cName,setCName]=useState(""); const [cBusiness,setCBusiness]=useState(""); const [cPhone,setCPhone]=useState(""); const [cEmail,setCEmail]=useState("");
  const [receiptProduct,setReceiptProduct]=useState<Product|null>(null); const [receiptQty,setReceiptQty]=useState(""); const [receiptNote,setReceiptNote]=useState("");
  const [orderCustomer,setOrderCustomer]=useState<string|null>(null); const [orderNote,setOrderNote]=useState(""); const [orderQty,setOrderQty]=useState<Record<string,string>>({});

  useEffect(()=>{
    const {data:listener}=supabase.auth.onAuthStateChange((event,next)=>{
      setSession(next);
      setReady(true);
      if (event === "SIGNED_IN" && next?.user) {
        // Defer the profile write until after the auth callback releases its lock.
        void Promise.resolve()
          .then(() => ensureMobileProfile(next.user))
          .catch(() => setNotice("Your account is signed in, but XiAV could not finish setting up your profile. Please reopen the app or contact support."));
      }
    });
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setReady(true);}).catch(()=>setReady(true));
    return ()=>listener.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    const handle=async(url:string|null|undefined)=>{
      if(!url)return;
      try {
        const callbackUrl = new URL(url);
        const code = callbackUrl.searchParams.get("code");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) setNotice("Sign-in could not be completed. Please open the confirmation link again.");
          return;
        }
        const errorDescription = callbackUrl.searchParams.get("error_description");
        if (errorDescription) {
          setNotice("Sign-in did not complete. Please return to XiAV and try again.");
        }
      } catch {
        // Ignore unrelated app links.
      }
    };
    Linking.getInitialURL().then(handle).catch(()=>undefined);
    const sub=Linking.addEventListener("url",({url})=>{void handle(url);});
    return ()=>sub.remove();
  },[]);

  const refreshWorkspaces=useCallback(async()=>{
    if(!session?.user.id)return;setWorkspaceLoading(true);
    try {
      const {data:members,error:memberError}=await supabase.from("organization_members").select("organization_id,role").eq("user_id",session.user.id).order("created_at");
      if(memberError)throw memberError;
      const ids=(members??[]).map(x=>x.organization_id);
      if(!ids.length){setWorkspaces([]);setWorkspace(null);return;}
      const {data:orgs,error}=await supabase.from("organizations").select("id,name,slug,country_code,default_currency").in("id",ids).eq("is_archived",false).order("created_at");
      if(error)throw error;
      const roles=new Map((members??[]).map(x=>[x.organization_id,x.role]));
      const list:Workspace[]=(orgs??[]).map(x=>({...x,default_currency:resolveCurrency(x.default_currency),role:roles.get(x.id)??"member"}));
      setWorkspaces(list);setWorkspace(old=>list.find(x=>x.id===old?.id)??list[0]??null);
    }catch{setNotice("XiAV could not load business access. Please try again.");}
    finally{setWorkspaceLoading(false);}
  },[session?.user.id]);
  useEffect(()=>{
    if(session?.user.id)void refreshWorkspaces();
    else{setWorkspaces([]);setWorkspace(null);setProducts([]);setCustomers([]);setOrders([]);setStock({});}
  },[session?.user.id,refreshWorkspaces]);

  const refreshData=useCallback(async()=>{
    if(!workspace?.id)return;setLoading(true);setProducts([]);setCustomers([]);setOrders([]);setStock({});
    try{
      const id=workspace.id;
      const [p,c,o,cash,approvals,storeOrders]=await Promise.all([
        supabase.from("products").select("id,name,sku,category,unit,selling_price,reorder_level").eq("organization_id",id).eq("is_active",true).order("name").limit(500),
        supabase.from("customers").select("id,name,business_name,phone,email").eq("organization_id",id).eq("is_active",true).order("name").limit(500),
        supabase.from("orders").select("id,order_number,customer_id,status,payment_status,total_amount,currency,created_at").eq("organization_id",id).order("created_at",{ascending:false}).limit(200),
        supabase.from("cash_book_entries").select("id,kind,amount,currency,description,category,occurred_on,receipt_status,order_id").eq("organization_id",id).gte("occurred_on",startOfWeekKey(dateKeyInZone(new Date())??new Date().toISOString().slice(0,10))).order("created_at",{ascending:false}).range(0,999),
        supabase.from("approval_requests").select("id,title,status").eq("organization_id",id).eq("status","pending").order("created_at",{ascending:false}).limit(50),
        supabase.from("storefront_order_requests").select("id",{count:"exact",head:true}).eq("organization_id",id).eq("status","new")
      ]);
      const failure=[p,c,o].find(x=>x.error);if(failure?.error)throw failure.error;
      const orderIds=(o.data??[]).map(row=>row.id);
      let orderPaymentError=false;
      let cashError=Boolean(cash.error);
      const cashRows=[...(cash.data??[])];
      if(!cash.error&&cashRows.length===1000){
        for(let offset=1000;;offset+=1000){
          const page=await supabase.from("cash_book_entries").select("id,kind,amount,currency,description,category,occurred_on,receipt_status,order_id,created_at").eq("organization_id",id).gte("occurred_on",startOfWeekKey(dateKeyInZone(new Date())??new Date().toISOString().slice(0,10))).order("created_at",{ascending:false}).range(offset,offset+999);
          if(page.error){cashError=true;cashRows.length=0;break;}
          const rows=page.data??[];
          cashRows.push(...rows);
          if(rows.length<1000)break;
        }
      }
      const orderPaymentRows:Array<{order_id:string|null;kind:string;amount:number;category:string|null;receipt_status:string}>=[];
      if(orderIds.length){
        for(let offset=0;;offset+=1000){
          const page=await supabase.from("cash_book_entries").select("order_id,kind,amount,category,receipt_status,created_at").eq("organization_id",id).in("order_id",orderIds).order("created_at",{ascending:true}).range(offset,offset+999);
          if(page.error){orderPaymentError=true;break;}
          const rows=page.data??[];
          orderPaymentRows.push(...rows);
          if(rows.length<1000)break;
        }
      }
      const orderPaymentTotals=new Map<string,{received:number;refunded:number}>();
      const ledgerOrderIds=new Set<string>();
      const reversedLedgerOrderIds=new Set<string>();
      for(const entry of orderPaymentRows){
        if(!entry.order_id)continue;
        ledgerOrderIds.add(entry.order_id);
        if(entry.receipt_status==="reversed"){reversedLedgerOrderIds.add(entry.order_id);continue;}
        if(entry.receipt_status!=="recorded")continue;
        const current=orderPaymentTotals.get(entry.order_id)??{received:0,refunded:0};
        if(entry.kind==="sale")current.received=Math.round((current.received+Number(entry.amount??0))*100)/100;
        if(entry.kind==="expense"&&entry.category==="Customer refund")current.refunded=Math.round((current.refunded+Number(entry.amount??0))*100)/100;
        orderPaymentTotals.set(entry.order_id,current);
      }
      setCashUnavailable(Boolean(cashError||orderPaymentError));
      setCashEntries(cashError?[]:(cashRows as typeof cashEntries));
      setApprovalsKnown(!approvals.error);
      setPendingApprovals(approvals.error?[]:((approvals.data??[]) as Array<{id:string;title:string}>));
      setNewOrders(storeOrders.error?null:(storeOrders.count??0));
      const movements:{product_id:string;quantity_delta:number}[]=[];
      for(let offset=0;;offset+=1000){
        const page=await supabase.from("stock_movements").select("id,created_at,product_id,quantity_delta").eq("organization_id",id).order("created_at",{ascending:true}).order("id",{ascending:true}).range(offset,offset+999);
        if(page.error)throw page.error;
        const rows=page.data??[];
        movements.push(...rows.map(row=>({product_id:row.product_id,quantity_delta:Number(row.quantity_delta)})));
        if(rows.length<1000)break;
      }
      setProducts((p.data??[]) as Product[]);setCustomers((c.data??[]) as Customer[]);
      setOrders((o.data??[]).map(row=>{
        const totals=orderPaymentTotals.get(row.id)??{received:0,refunded:0};
        const hasLedger=ledgerOrderIds.has(row.id);
        const legacyPaidWithoutLedger=!hasLedger&&["paid","partially_paid","partially_refunded","refunded"].includes(row.payment_status);
        const net=Math.max(totals.received-totals.refunded,0);
        const ledgerAvailable=!orderPaymentError&&!legacyPaidWithoutLedger&&!reversedLedgerOrderIds.has(row.id);
        return {...row,has_cash_book_entry:hasLedger,paid_amount:totals.received,refunded_amount:totals.refunded,outstanding_amount:ledgerAvailable?Math.max(Number(row.total_amount)-net,0):0,refundable_amount:ledgerAvailable?Math.max(totals.received-totals.refunded,0):0,payment_ledger_available:ledgerAvailable};
      }) as Order[]);
      const quantities:Record<string,number>={};for(const row of movements)quantities[row.product_id]=(quantities[row.product_id]??0)+Number(row.quantity_delta);
      setStock(quantities);
    }catch{setNotice("XiAV could not refresh this shop's records. Your data has not been changed.");}
    finally{setLoading(false);}
  },[workspace?.id]);
  useEffect(()=>{if(workspace?.id)void refreshData();else{setProducts([]);setCustomers([]);setOrders([]);setStock({});}},[workspace?.id,refreshData]);

  const lowStock=useMemo(()=>products.filter(p=>(stock[p.id]??0)<=Number(p.reorder_level??0)),[products,stock]);
  const shownProducts=useMemo(()=>products.filter(p=>(p.name+" "+p.sku+" "+(p.category??"")).toLowerCase().includes(query.toLowerCase())),[products,query]);
  const shownCustomers=useMemo(()=>customers.filter(c=>(c.name+" "+(c.business_name??"")+" "+(c.phone??"")).toLowerCase().includes(query.toLowerCase())),[customers,query]);

  const createWorkspace=async()=>{
    const name=workspaceName.trim();if(name.length<2||name.length>120||!session?.user.id){setNotice("Enter a business name between 2 and 120 characters.");return;}
    setBusy(true);try{
      const slug=name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,36)||"business";
      const {error}=await supabase.from("organizations").insert({name,slug:slug+"-"+uid().slice(0,8),country_code:"UG",default_currency:"UGX",created_by:session.user.id});
      if(error)throw error;setWorkspaceModal(false);setWorkspaceName("");await refreshWorkspaces();setNotice("Your business is saved. Next, add what you sell.");
    }catch{setNotice("Could not save that business. Check the name and try again.");}finally{setBusy(false);}
  };
  const addProduct=async()=>{
    if(!workspace||!session?.user.id)return;
    const price=Number(pPrice),cost=pCost.trim()===""?null:Number(pCost),reorder=Number(pReorder||0),opening=Number(pOpening||0);
    const name=pName.trim(),sku=pSku.trim(),category=pCategory.trim(),unit=pUnit.trim()||"unit";
    const productCode=sku||name.toUpperCase().replace(/[^A-Z0-9]+/g,"").slice(0,8)+"-" + uid().slice(0,4).toUpperCase();
    if(name.length<2||name.length>180||!productCode||productCode.length>80||pPrice.trim()===""||!Number.isFinite(price)||price<0||(cost!==null&&(!Number.isFinite(cost)||cost<0))||category.length>100||unit.length>24||!Number.isFinite(reorder)||reorder<0||!Number.isFinite(opening)||opening<0||opening>1_000_000_000||Math.round(opening*1000)!==opening*1000){
      setNotice("Check the product name, selling price and how many you have.");return;
    }
    if(!canManage(workspace.role)){setNotice("Only owners, administrators and managers can add products.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("create_product_with_opening_stock",{
        p_organization_id:workspace.id,
        p_sku:productCode,
        p_name:name,
        p_category:category||null,
        p_unit:unit,
        p_cost_price:cost,
        p_selling_price:price,
        p_reorder_level:reorder,
        p_initial_quantity:opening
      });
      if(error)throw error;
      const product=data as {id?:string;name?:string;initial_quantity?:number;unit?:string}|null;
      if(!product?.id||!product.name)throw new Error("Product creation was not confirmed");
      const quantity=Number(product.initial_quantity??opening);
      const msg="Product "+product.name+" saved."+(quantity>0?" Opening quantity: "+quantity+" "+(product.unit??unit)+" saved in the same transaction.":"");
      setProductModal(false);setPName("");setPSku("");setPCategory("");setPUnit("piece");setPPrice("");setPCost("");setPReorder("0");setPOpening("0");setSetupSell("");
      await refreshData();setNotice(msg);
    }catch(error){
      const code=typeof error==="object"&&error!==null&&"code" in error?String((error as {code?:unknown}).code??""):"";
      if(code==="23505")setNotice("That product code is already used. Change the code and try again.");
      else if(code==="42501")setNotice("This account cannot add products. Ask the owner for help.");
      else setNotice("The product was not saved. Check the details and try again.");
    }finally{setBusy(false);}
  };
  const addCustomer=async()=>{
    if(!workspace)return;const name=cName.trim();if(name.length<2||cPhone.length>40||cEmail.length>254||(cEmail.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail.trim()))){setNotice("Enter a valid customer name and check contact details.");return;}
    if(!canWrite(workspace.role)){setNotice("Your role cannot create customers.");return;}
    setBusy(true);try{
      const {error}=await supabase.from("customers").insert({organization_id:workspace.id,name,business_name:cBusiness.trim()||null,phone:cPhone.trim()||null,email:cEmail.trim().toLowerCase()||null,is_active:true});
      if(error)throw error;setCustomerModal(false);setCName("");setCBusiness("");setCPhone("");setCEmail("");await refreshData();setNotice("Customer "+name+" saved.");
    }catch{setNotice("Could not save this customer. Check workspace access and try again.");}finally{setBusy(false);}
  };
  const openReceipt=(product:Product)=>{setReceiptProduct(product);setReceiptQty("");setReceiptNote("");setReceiptModal(true);};
  const receiveStock=async()=>{
    if(!workspace||!session?.user.id||!receiptProduct)return;const qty=Number(receiptQty);
    if(!Number.isFinite(qty)||qty<=0||Math.round(qty*1000)!==qty*1000){setNotice("Enter a positive quantity that has already arrived.");return;}
    if(!canWrite(workspace.role)){setNotice("Your role cannot record stock.");return;}
    setBusy(true);try{
      const {error}=await supabase.from("stock_movements").insert({organization_id:workspace.id,product_id:receiptProduct.id,movement_type:"purchase",quantity_delta:qty,note:receiptNote.trim()||"Received stock recorded by an authorised user.",recorded_by:session.user.id});
      if(error)throw error;const label=receiptProduct.name+" ("+qty+" "+receiptProduct.unit+")";setReceiptModal(false);setReceiptProduct(null);await refreshData();setNotice("Received stock recorded for "+label+".");
    }catch{setNotice("Stock receipt was not confirmed. Please review the record and try again.");}finally{setBusy(false);}
  };
  const createOrder=async()=>{
    if(!workspace)return;
    const entered=products.filter(p=>(orderQty[p.id]??"").trim().length>0).map(p=>({product_id:p.id,quantity:Number(orderQty[p.id])}));
    const lines=entered.filter(x=>x.quantity>0);
    if(!entered.length||entered.some(x=>!Number.isFinite(x.quantity)||x.quantity<=0||x.quantity>1000000000||Math.round(x.quantity*1000)!==x.quantity*1000)){setNotice("Choose at least one product and enter valid quantities (up to 3 decimal places).");return;}
    if(!canWrite(workspace.role)){setNotice("Your role cannot create orders.");return;}
    setBusy(true);try{
      const {data,error}=await supabase.rpc("create_order",{p_organization_id:workspace.id,p_request_key:uid(),p_customer_id:orderCustomer,p_lines:lines,p_notes:orderNote.trim()||null});
      if(error||!data||typeof data!=="object")throw error??new Error("Order not confirmed");
      const row=data as {order_id?:string;order_number?:string;total_amount?:number;currency?:string};
      if(!row.order_id||!row.order_number)throw new Error("Order not confirmed");
      setOrderModal(false);setOrderCustomer(null);setOrderNote("");setOrderQty({});await refreshData();
      setNotice("Draft "+row.order_number+" created: "+money(Number(row.total_amount??0),row.currency??workspace.default_currency)+". Confirm the sale when it is real so stock can be updated.");
    }catch{setNotice("Could not create this draft order. Check the selected products, customer and workspace role.");}finally{setBusy(false);}
  };
  const confirmOrder=async(order:Order)=>{
    if(!workspace||!canWrite(workspace.role)){setNotice("Your role cannot confirm orders.");return;}
    setBusy(true);try{
      const {data,error}=await supabase.rpc("confirm_order",{p_order_id:order.id});
      if(error||!data)throw error??new Error("Order was not confirmed");
      await supabase.rpc("ensure_order_public_links",{p_order_id:order.id});
      await supabase.rpc("draft_low_stock_purchase_orders",{p_organization_id:workspace.id});
      await refreshData();setNotice("Order "+order.order_number+" confirmed. Stock was updated from the sold quantities. A receipt link is ready on the website.");
    }catch(error){
      const message=typeof error==="object"&&error!==null&&"message" in error?String((error as {message?:unknown}).message??""):"";
      console.error("[XiAV confirm sale]", message ? "ConfirmFailed" : "UnknownError");
      setNotice(friendlyError(message, "XiAV could not confirm that sale. Stock was not changed."));
    }finally{setBusy(false);}
  };
  const openOrderMoneyMovement=(order:Order,movement:"payment"|"refund")=>{
    const amount=movement==="payment"?Number(order.outstanding_amount??0):Number(order.refundable_amount??0);
    setPaymentOrder(order);setPaymentMovement(movement);setPaymentAmount(amount>0?String(amount):"");
    setPaymentMethod("cash");setPaymentReference("");setPaymentRequestKey(uid());setPaymentModal(true);
  };
  const saveOrderMoneyMovement=async()=>{
    if(!paymentOrder||!workspace||!canWrite(workspace.role)||busy)return;
    const amount=Number(paymentAmount);
    if(!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100){setNotice("Enter a positive amount with no more than two decimal places.");return;}
    if(["mobile_money","bank_transfer"].includes(paymentMethod)&&!paymentReference.trim()){setNotice("Enter the mobile-money or bank transaction reference.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("record_order_cash_movement",{
        p_order_id:paymentOrder.id,
        p_movement:paymentMovement,
        p_amount:amount,
        p_payment_method:paymentMethod,
        p_payment_reference:paymentReference.trim()||null,
        p_request_key:paymentRequestKey||uid()
      });
      if(error||!data)throw error??new Error("Payment movement was not recorded");
      const result=data as {outstanding_amount?:number;refundable_amount?:number;payment_status?:string;idempotent?:boolean};
      const balance=paymentMovement==="payment"?Number(result.outstanding_amount??0):Number(result.refundable_amount??0);
      setPaymentModal(false);setPaymentOrder(null);setPaymentAmount("");setPaymentReference("");setPaymentRequestKey("");
      await refreshData();
      setNotice((result.idempotent?"This entry was already recorded. ":"")+(paymentMovement==="payment"?"Payment received: ":"Refund recorded: ")+money(amount,paymentOrder.currency)+". "+(paymentMovement==="payment"?"Balance remaining: ":"Still refundable: ")+money(balance,paymentOrder.currency)+". Status: "+String(result.payment_status??"updated").replaceAll("_"," ")+".");
    }catch(error){
      const message=typeof error==="object"&&error!==null&&"message" in error?String((error as {message?:unknown}).message??""):"";
      setNotice(friendlyError(message,"XiAV could not safely record this movement. No payment status was assumed."));
    }finally{setBusy(false);}
  };
  const signOut=async()=>{const {error}=await supabase.auth.signOut();if(error)setNotice("Sign-out could not be completed. Try again.");else setNotice("");};

  if(!isSupabaseConfigured)return <SafeAreaView style={s.auth}><StatusBar barStyle="light-content"/><View style={s.setup}><BrandLogo width={210}/><Text style={s.authTitle}>Connect XiAV to its business data</Text><Text style={s.muted}>Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to apps/mobile/.env. Use a publishable key only. Never put a secret or service-role key in a phone app.</Text></View></SafeAreaView>;
  if(!ready)return <SafeAreaView style={s.loading}><ActivityIndicator color={palette.cyan} size="large"/><Text style={s.muted}>Preparing your secure workspace…</Text></SafeAreaView>;
  if(!session)return <AuthScreen/>;

  const todayKey=dateKeyInZone(new Date())??new Date().toISOString().slice(0,10);
  const weekStart=startOfWeekKey(todayKey);
  const shopCurrency=resolveCurrency(workspace?.default_currency);
  const todayCash=summarizeCashBook({entries:cashEntries,orders,currency:shopCurrency,startKey:todayKey,endKey:todayKey});
  const weekCash=summarizeCashBook({entries:cashEntries,orders,currency:shopCurrency,startKey:weekStart,endKey:todayKey});
  const spokenSummary=buildDailySpokenSummary({itemsSold:0,today:todayCash,lowStockNames:lowStock.map(p=>p.name),inactiveCustomerCount:0});

  const today=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>TODAY</Text><Text style={s.pageTitle}>Hello.</Text><Text style={s.muted}>Here is {workspace?.name??"your shop"} in plain words.</Text></View>
    {!products.length&&canManage(workspace?.role??"")?<Panel><Text style={s.cardTitle}>Finish setup</Text><Text style={s.muted}>Your business is saved. Add one product to start tracking its price and stock.</Text><Field label="FIRST PRODUCT NAME" value={setupSell} onChangeText={setSetupSell} placeholder="e.g. Maize flour"/><ActionButton title="Continue with this product" disabled={setupSell.trim().length<2} onPress={()=>{setPName(setupSell.trim());setPCategory("");setProductModal(true);}}/></Panel>:null}
    <Panel><Text style={s.cardTitle}>Daily summary</Text><Text style={s.muted}>{spokenSummary}</Text><ActionButton title="Hear today's summary" onPress={()=>{const spoken=toSpokenText(spokenSummary); if(spoken) Speech.speak(spoken,{language:"en-UG",rate:0.92});}}/></Panel>
    <View style={s.stats}><StatCard label="PRODUCTS" value={products.length} detail="In My stock"/><StatCard label="CUSTOMERS" value={customers.length} detail="People who buy" tone="cyan"/><StatCard label="SALES" value={orders.length} detail="Written down" tone="green"/><StatCard label="RUNNING LOW" value={lowStock.length} detail="Need a refill soon" tone="amber"/></View>
    <SectionTitle title="Needs attention" detail="Things to check today."/>
    {lowStock.length?lowStock.slice(0,5).map(p=><Pressable key={p.id} style={s.listRow} onPress={()=>setTab("stock")}><View style={{flex:1}}><Text style={s.strong}>{p.name} is running low</Text><Text style={s.small}>Tap to open My stock</Text></View><Badge tone="amber">{stock[p.id]??0} left</Badge></Pressable>):<Panel><Text style={s.strong}>Stock looks fine</Text><Text style={s.muted}>When something is running low, it will show here. Tap My stock to add products.</Text></Panel>}
    <SectionTitle title="Recent sales" detail="Your latest sales." action={<Pressable onPress={()=>setTab("orders")}><Text style={s.link}>View all</Text></Pressable>}/>
    {orders.slice(0,4).map(o=><View key={o.id} style={s.orderRow}><View style={{flex:1}}><Text style={s.strong}>{o.order_number}</Text><Text style={s.small}>{dateLabel(o.created_at)} · {o.payment_status}</Text></View><View style={{alignItems:"flex-end",gap:5}}><Text style={s.strong}>{money(Number(o.total_amount),o.currency)}</Text><Badge tone={o.status==="completed"?"green":"blue"}>{o.status}</Badge></View></View>)}
  </PageScroll>;

  const stockPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>MY STOCK</Text><Text style={s.pageTitle}>My stock</Text><Text style={s.muted}>See what you have and what is running low.</Text></View>
    <View style={s.stats}><StatCard label="PRODUCTS" value={products.length} detail="Items you sell"/><StatCard label="RUNNING LOW" value={lowStock.length} detail="Need a refill" tone="amber"/></View>
    {canManage(workspace?.role??"")?<ActionButton title="+ Add a product" onPress={()=>setProductModal(true)}/>:null}
    <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Search products" placeholderTextColor={palette.subtle}/>
    {shownProducts.length?shownProducts.map(p=>{const q=stock[p.id]??0;const low=q<=Number(p.reorder_level??0);return <Panel key={p.id}>
      <View style={s.row}><View style={{flex:1}}><Text style={s.strong}>{p.name}</Text><Text style={s.small}>{p.sku}{p.category?" · "+p.category:""}</Text></View><Badge tone={low?"amber":"green"}>{low?"Low stock":"In stock"}</Badge></View>
      <View style={s.row}><View><Text style={s.stockNumber}>{q.toLocaleString("en-UG")} <Text style={s.muted}>{p.unit}</Text></Text><Text style={s.small}>Reorder at {p.reorder_level}</Text></View><View style={{alignItems:"flex-end"}}><Text style={s.strong}>{money(Number(p.selling_price),workspace?.default_currency)}</Text><Text style={s.small}>Selling price</Text></View></View>
      {canWrite(workspace?.role??"")?<ActionButton title="Stock arrived" onPress={()=>openReceipt(p)} variant="secondary" compact/>:null}
    </Panel>}):<Panel><EmptyState title={query?"No matching products":"Your catalogue is ready"} detail={query?"Try a different search.":"Add a product, set its price and record the quantity you already have."} action={canManage(workspace?.role??"")?<ActionButton title="Add a product" onPress={()=>setProductModal(true)}/>:undefined}/></Panel>}
  </PageScroll>;

  const ordersPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>SALES</Text><Text style={s.pageTitle}>Sales</Text><Text style={s.muted}>Track each payment, remaining balance and refund for every order.</Text></View>
    <View style={s.stats}><StatCard label="ALL SALES" value={orders.length} detail="In this shop"/><StatCard label="NOT YET PAID" value={orders.filter(o=>Number(o.outstanding_amount??0)>0).length} detail="Balance still due" tone="amber"/></View>
    {canWrite(workspace?.role??"")&&products.length?<ActionButton title="+ New sale" onPress={()=>setOrderModal(true)}/>:null}
    {orders.length?orders.map(o=>{
      const received=Number(o.paid_amount??0),refunded=Number(o.refunded_amount??0);
      const balance=Number(o.outstanding_amount??0),refundable=Number(o.refundable_amount??0);
      const canRecord=canWrite(workspace?.role??"")&&["confirmed","processing","fulfilled"].includes(o.status)&&o.payment_status!=="under_review"&&o.payment_ledger_available!==false;
      return <Panel key={o.id}>
        <View style={s.row}><View style={{flex:1}}><Text style={s.strong}>{o.order_number}</Text><Text style={s.small}>{dateLabel(o.created_at)} · {customers.find(c=>c.id===o.customer_id)?.name??"Walk-in customer"}</Text></View><Text style={s.strong}>{money(Number(o.total_amount),o.currency)}</Text></View>
        <View style={s.row}><Badge tone={o.status==="fulfilled"?"green":"blue"}>{o.status==="fulfilled"?"Delivered":o.status}</Badge><Badge tone={o.payment_status==="paid"?"green":o.payment_status==="under_review"?"amber":"blue"}>{o.payment_status.replaceAll("_"," ")}</Badge></View>
        {o.payment_ledger_available===false?<Text style={s.small}>Payment history needs review before XiAV can record another movement.</Text>:<View style={{gap:4}}><Text style={s.small}>Received: {money(received,o.currency)} · Refunded: {money(refunded,o.currency)}</Text><Text style={s.small}>Balance due: {money(balance,o.currency)} · Refundable: {money(refundable,o.currency)}</Text></View>}
        {(o.status==="draft"||o.status==="processing")&&canWrite(workspace?.role??"")?<ActionButton title="Confirm sale and update stock" onPress={()=>void confirmOrder(o)} variant="secondary" compact/>:null}
        {canRecord&&balance>0?<ActionButton title="Record payment received" onPress={()=>openOrderMoneyMovement(o,"payment")} variant="secondary" compact/>:null}
        {canRecord&&refundable>0?<ActionButton title="Record refund paid" onPress={()=>openOrderMoneyMovement(o,"refund")} variant="quiet" compact/>:null}
      </Panel>;
    }):<Panel><EmptyState title="No sales yet" detail={products.length?"Tap New sale when a customer is ready to buy.":"Add a product first, then write a sale."} action={products.length&&canWrite(workspace?.role??"")?<ActionButton title="New sale" onPress={()=>setOrderModal(true)}/>:undefined}/></Panel>}
    <Text style={s.small}>A saved sale does not change stock until you confirm it. Recording a payment or refund updates the money ledger, but never transfers money or verifies an offline transfer.</Text>
  </PageScroll>;

  const customersPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>CUSTOMERS</Text><Text style={s.pageTitle}>Customers</Text><Text style={s.muted}>Keep the people who buy from you in one list.</Text></View>
    <View style={s.stats}><StatCard label="CUSTOMERS" value={customers.length} detail="In this shop" tone="cyan"/></View>
    {canWrite(workspace?.role??"")?<ActionButton title="+ Add customer" onPress={()=>setCustomerModal(true)}/>:null}
    <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Search by name, business or phone" placeholderTextColor={palette.subtle}/>
    {shownCustomers.length?shownCustomers.map(c=><Panel key={c.id} style={s.customer}><View style={s.avatar}><Text style={s.avatarText}>{c.name.slice(0,1).toUpperCase()}</Text></View><View style={{flex:1,gap:3}}><Text style={s.strong}>{c.name}</Text>{c.business_name?<Text style={s.small}>{c.business_name}</Text>:null}{c.phone?<Text style={s.small}>{c.phone}</Text>:null}{c.email?<Text style={s.small}>{c.email}</Text>:null}</View></Panel>):<Panel><EmptyState title={query?"No matching customers":"Build your customer book"} detail={query?"Try another search.":"Add customer details to make future orders easier to record."} action={canWrite(workspace?.role??"")?<ActionButton title="Add customer" onPress={()=>setCustomerModal(true)}/>:undefined}/></Panel>}
  </PageScroll>;

  const settingsPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>MORE</Text><Text style={s.pageTitle}>More</Text><Text style={s.muted}>Your account, shop and plans.</Text></View>
    <Panel><Text style={s.kicker}>SIGNED IN AS</Text><Text style={s.cardTitle}>{session.user.email??"XiAV account"}</Text><Text style={s.muted}>Your shop records stay private to you and the people you add.</Text></Panel>
    <Panel><Text style={s.kicker}>MY BUSINESS</Text><Text style={s.cardTitle}>{workspace?.name??"No business selected"}</Text><Text style={s.muted}>{workspace?workspace.default_currency+" · "+workspace.role:"Save a business name to begin."}</Text><ActionButton title="Switch business" onPress={()=>setSwitcher(true)} variant="secondary"/><ActionButton title="Add another business" onPress={()=>setWorkspaceModal(true)} variant="quiet"/></Panel>
    <Panel><Text style={s.kicker}>PLANS</Text><Text style={s.cardTitle}>{PLAN_CATALOG.free.name} · {PLAN_CATALOG.free.priceLabel}</Text><Text style={s.muted}>{PLAN_CATALOG.start.name}: {PLAN_CATALOG.start.priceLabel}</Text><Text style={s.muted}>{PLAN_CATALOG.pro.name}: {PLAN_CATALOG.pro.priceLabel}</Text><Text style={s.muted}>{PLAN_CATALOG.business.name}: {PLAN_CATALOG.business.priceLabel}</Text><Text style={s.small}>Plan requests and invoices are handled in the XiAV web dashboard. No automatic subscription charge is taken in this app.</Text></Panel>
    <Panel><Text style={s.kicker}>YOUR OK</Text><Text style={s.muted}>XiAV does not send money or messages for you. A saved sale is not a payment until you mark it paid.</Text></Panel>
    <ActionButton title="Sign out" onPress={()=>void signOut()} variant="danger"/>
    <Text style={s.small}>Account deletion is not yet available inside this initial build. A secure deletion and data-retention process is still required before public App Store submission.</Text>
  </PageScroll>;

  const openApp=(id:MobileAppId)=>{setTab((id==="sell"?"storefront":id) as Tab);setQuery("");};
  const launcherApps=MOBILE_APPS.map(app=>({
    ...app,
    badge: app.id==="approvals"?(approvalsKnown?pendingApprovals.length:null):app.id==="orders"?newOrders:app.id==="stock"?(loading?null:lowStock.length):null
  }));
  const currentApp=MOBILE_APPS.find(app=>app.id===tab)??(tab==="settings"?{id:"settings" as MobileAppId,label:"More",color:"#5C7CFA",glyph:"Me"}:tab==="trade"?{id:"trade" as MobileAppId,label:"Trade",color:"#5C7CFA",glyph:"Tr"}:null);
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Kampala",hour:"numeric",hour12:false}).format(new Date()));
  const greeting=(hour<12?"Good morning":hour<17?"Good afternoon":"Good evening")+", "+((session.user.email??"there").split("@")[0]);
  const emptyWallet=todayCash.moneyIn===0&&todayCash.moneyOut===0;
  const stories=[
    ...(newOrders?[{id:"orders",label:"New order",tab:"orders" as Tab}]:[]),
    ...lowStock.slice(0,2).map(p=>({id:p.id,label:"Low stock",tab:"stock" as Tab})),
  ];
  const needsYou=[
    ...pendingApprovals.slice(0,2).map(item=>({id:item.id,title:item.title,detail:"Waiting for your OK",tab:"approvals" as Tab,action:"Approve"})),
    ...lowStock.slice(0,1).map(p=>({id:p.id,title:p.name+" is running low",detail:"Reorder when you are ready",tab:"supplies" as Tab,action:"Reorder"})),
  ].slice(0,3);
  const home=()=> <PageScroll>
    <Text style={s.pageTitle}>{greeting}</Text>
    <Panel>
      <Text style={s.cardTitle}>Today</Text>
      {emptyWallet?<Text style={s.muted}>No sales yet today</Text>:<View style={s.stats}><StatCard label="MONEY IN" value={Math.round(todayCash.moneyIn).toLocaleString("en-UG")} detail={shopCurrency}/><StatCard label="MONEY OUT" value={Math.round(todayCash.moneyOut).toLocaleString("en-UG")} detail={shopCurrency} tone="amber"/><StatCard label="YOU KEPT" value={Math.round(todayCash.kept).toLocaleString("en-UG")} detail={shopCurrency} tone="green"/></View>}
    </Panel>
    <TalkHero onPress={()=>setTab("talk")}/>
    {stories.length?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingVertical:8}}>{stories.map(story=><Pressable key={story.id} onPress={()=>setTab(story.tab)} style={{alignItems:"center",width:76}}><View style={{width:64,height:64,borderRadius:32,borderWidth:2,borderColor:palette.cyan,alignItems:"center",justifyContent:"center",backgroundColor:palette.surfaceRaised}}><Text style={s.strong}>{story.label.slice(0,1)}</Text></View><Text style={s.small}>{story.label}</Text></Pressable>)}</ScrollView>:null}
    {!products.length&&canManage(workspace?.role??"")?<Panel><Text style={s.cardTitle}>Finish setup</Text><Text style={s.muted}>Your business is saved. Add one product to start tracking its price and stock.</Text><Field label="FIRST PRODUCT NAME" value={setupSell} onChangeText={setSetupSell} placeholder="e.g. Maize flour"/><ActionButton title="Continue with this product" disabled={setupSell.trim().length<2} onPress={()=>{setPName(setupSell.trim());setPCategory("");setProductModal(true);}}/></Panel>:null}
    <AppLauncher apps={launcherApps} onOpen={openApp}/>
    <Panel>
      <Text style={s.cardTitle}>Needs you</Text>
      {needsYou.length?needsYou.map(item=><Pressable key={item.id} style={s.listRow} onPress={()=>setTab(item.tab)}><View style={{flex:1}}><Text style={s.strong}>{item.title}</Text><Text style={s.small}>{item.detail}</Text></View><Text style={s.link}>{item.action}</Text></Pressable>):<Text style={s.muted}>Nothing needs you right now.</Text>}
    </Panel>
  </PageScroll>;
  const moneyPage=()=> <PageScroll>
    {workspace&&session?<CashBookCard organizationId={workspace.id} userId={session.user.id} role={workspace.role} currency={shopCurrency} today={todayCash} week={weekCash} entries={cashEntries} unavailable={cashUnavailable} onSaved={refreshData}/>:null}
  </PageScroll>;
  const talkPage=()=> <PageScroll>
    <VoiceAssistant
      workspace={workspace!}
      accessToken={session.access_token}
      apiBaseUrl={process.env.EXPO_PUBLIC_XIAV_API_URL}
      products={products}
      customers={customers}
      orders={orders}
      stock={stock}
      onPrepareProduct={(draft) => {
        setPName(draft.name); setPSku(draft.sku); setPCategory(draft.category); setPUnit(draft.unit);
        setPPrice(draft.sellingPrice); setPCost(draft.costPrice); setPReorder(draft.reorderLevel); setPOpening(draft.initialQuantity);
        setProductModal(true);
      }}
      onPrepareCustomer={(draft) => {
        setCName(draft.name); setCBusiness(draft.businessName); setCPhone(draft.phone); setCEmail(draft.email);
        setCustomerModal(true);
      }}
      onPrepareStock={(product, quantity) => {
        setReceiptProduct(product); setReceiptQty(String(quantity)); setReceiptNote(""); setReceiptModal(true);
      }}
      onOpenApprovals={() => setTab("approvals")}
      onChanged={refreshData}
    />
  </PageScroll>;
  const approvalsPage=()=> <MobileApprovalsInbox
    workspace={workspace!}
    userId={session.user.id}
    accessToken={session.access_token}
    apiBaseUrl={process.env.EXPO_PUBLIC_XIAV_API_URL}
    onChanged={refreshData}
  />;
  const plansPage=()=> <PageScroll>
    <Panel><Text style={s.kicker}>PLANS</Text><Text style={s.cardTitle}>{PLAN_CATALOG.free.name}</Text><Text style={s.muted}>{PLAN_CATALOG.free.priceLabel}. {PLAN_CATALOG.free.summary}</Text><Text style={s.muted}>{PLAN_CATALOG.pro.name}: {PLAN_CATALOG.pro.priceLabel}. {PLAN_CATALOG.pro.summary}</Text></Panel>
  </PageScroll>;

  const inner= !workspace
    ? <PageScroll><View style={s.intro}><Text style={s.eyebrow}>WELCOME TO XIAV</Text><Text style={s.pageTitle}>Start with your shop.</Text><Text style={s.muted}>1. Business name. 2. What you sell. 3. First product.</Text></View><Panel><EmptyState title="No business yet" detail="Write the name customers know. Then add what you sell." action={<ActionButton title="Save my business" onPress={()=>setWorkspaceModal(true)}/>} /></Panel></PageScroll>
    : tab==="home"?home():tab==="today"?today():tab==="money"?moneyPage():tab==="stock"?stockPage():tab==="orders"?ordersPage():tab==="customers"?customersPage():tab==="talk"?talkPage():tab==="approvals"?approvalsPage():tab==="storefront"?<StorefrontManager workspace={workspace} products={products} onChanged={refreshData}/>:tab==="riders"?<PageScroll><ShopLoopMobile workspace={workspace} section="riders"/></PageScroll>:tab==="suppliers"?<PageScroll><ShopLoopMobile workspace={workspace} section="suppliers"/></PageScroll>:tab==="supplies"?<PageScroll><ShopLoopMobile workspace={workspace} section="supplies"/></PageScroll>:tab==="plans"?plansPage():tab==="trade"?<TradeNetwork workspace={workspace} products={products} stock={stock} userId={session.user.id}/>:settingsPage();
  const content=<>{workspace&&tab!=="home"&&currentApp?<InnerAppBar title={currentApp.label} color={currentApp.color} glyph={currentApp.glyph} onBack={()=>setTab("home")}/>:null}{inner}</>;

  return <SafeAreaView style={s.app}>
    <StatusBar barStyle="light-content"/>
    <View style={s.header}>
      <View style={s.brand}><BrandMark size={37}/><View><Text style={s.brandName}>XiAV</Text><Text style={s.brandTag}>BUSINESS, IN MOTION</Text></View></View>
      <Pressable style={s.workspaceButton} onPress={()=>setSwitcher(true)}><View style={s.dot}/><View style={{maxWidth:135}}><Text style={s.kicker}>MY BUSINESS</Text><Text style={s.workspaceText} numberOfLines={1}>{workspace?.name??(workspaceLoading?"Loading…":"Choose business")}</Text></View><Text style={s.chevron}>⌄</Text></Pressable>
    </View>
    {notice?<Pressable style={s.notice} onPress={()=>setNotice("")}><Text style={s.noticeText}>{notice}</Text><Text style={s.close}>×</Text></Pressable>:null}
    {loading||workspaceLoading?<View style={s.sync}><ActivityIndicator color={palette.cyan}/><Text style={s.small}>Loading your shop…</Text></View>:null}
    <View style={s.main}>{content}</View>
    <View style={s.tabBar}>
      <Pressable onPress={()=>{setTab("home");setQuery("");}} style={s.tab}><Text style={[s.tabText,tab==="home"&&s.tabTextOn]}>Home</Text></Pressable>
      <Pressable onPress={()=>{setTab("orders");setQuery("");}} style={s.tab}><Text style={[s.tabText,tab==="orders"&&s.tabTextOn]}>Orders</Text></Pressable>
      <Pressable onPress={()=>{setTab("storefront");setQuery("");}} style={[s.tab,{marginTop:-18}]}><View style={{width:54,height:54,borderRadius:27,backgroundColor:palette.blue,alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:palette.cyan}}><Text style={{color:"#fff",fontWeight:"800"}}>Cam</Text></View></Pressable>
      <Pressable onPress={()=>{setTab("talk");setQuery("");}} style={s.tab}><Text style={[s.tabText,tab==="talk"&&s.tabTextOn]}>Talk</Text></Pressable>
      <Pressable onPress={()=>{setTab("settings");setQuery("");}} style={s.tab}><Text style={[s.tabText,tab==="settings"&&s.tabTextOn]}>More</Text></Pressable>
    </View>

    <FormModal visible={paymentModal} title={paymentMovement==="payment"?"Record a payment received":"Record a customer refund"} subtitle={paymentOrder?paymentOrder.order_number+" · "+money(Number(paymentOrder.total_amount),paymentOrder.currency):""} onClose={()=>{setPaymentModal(false);setPaymentOrder(null);setPaymentRequestKey("");}}>
      {paymentOrder?<>
        <Text style={s.muted}>{paymentMovement==="payment"?"Outstanding balance: "+money(Number(paymentOrder.outstanding_amount??0),paymentOrder.currency):"Amount still refundable: "+money(Number(paymentOrder.refundable_amount??0),paymentOrder.currency)}</Text>
        <Field label={"AMOUNT ("+paymentOrder.currency+")"} value={paymentAmount} onChangeText={setPaymentAmount} placeholder="e.g. 25000"/>
        <Text style={s.kicker}>{paymentMovement==="payment"?"HOW DID THE MONEY ARRIVE?":"HOW WAS THE REFUND PAID?"}</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
          {(["cash","mobile_money","bank_transfer","card","other"] as const).map(method=><Pressable key={method} onPress={()=>setPaymentMethod(method)} style={{borderWidth:1,borderColor:paymentMethod===method?palette.cyan:palette.line,borderRadius:10,paddingHorizontal:12,paddingVertical:9,backgroundColor:paymentMethod===method?palette.surfaceRaised:palette.surface}}><Text style={s.small}>{method.replaceAll("_"," ")}</Text></Pressable>)}
        </View>
        <Field label={"TRANSACTION REFERENCE "+(["mobile_money","bank_transfer"].includes(paymentMethod)?"(REQUIRED)":"(OPTIONAL)")} value={paymentReference} onChangeText={setPaymentReference} placeholder="Mobile-money or bank reference"/>
        <Text style={s.small}>XiAV records what your business says it received or returned. It does not transfer money or independently verify an offline payment.</Text>
        <ActionButton title={paymentMovement==="payment"?"Confirm payment received":"Confirm refund paid"} disabled={busy||!paymentAmount.trim()||Number(paymentAmount)>(paymentMovement==="payment"?Number(paymentOrder.outstanding_amount??0):Number(paymentOrder.refundable_amount??0))||(["mobile_money","bank_transfer"].includes(paymentMethod)&&!paymentReference.trim())} onPress={()=>void saveOrderMoneyMovement()}/>
      </>:null}
    </FormModal>
    <FormModal visible={switcher} title="Your businesses" subtitle="Switch between private workspaces." onClose={()=>setSwitcher(false)}>
      {workspaces.map(w=><Pressable key={w.id} style={[s.workspaceOption,workspace?.id===w.id&&s.workspaceSelected]} onPress={()=>{setWorkspace(w);setSwitcher(false);setTab("home");setQuery("");}}><BrandMark size={29}/><View style={{flex:1}}><Text style={s.strong}>{w.name}</Text><Text style={s.small}>{w.country_code} · {w.role}</Text></View>{workspace?.id===w.id?<Badge tone="green">Active</Badge>:null}</Pressable>)}
      <ActionButton title="Create another business" onPress={()=>{setSwitcher(false);setWorkspaceModal(true);}} variant="secondary"/>
    </FormModal>
    <FormModal visible={workspaceModal} title="Save your business" subtitle="Records stay private to this shop." onClose={()=>setWorkspaceModal(false)}>
      <Field label="BUSINESS NAME" value={workspaceName} onChangeText={setWorkspaceName} placeholder="e.g. Nakato Shop"/>
      <Text style={s.small}>New shops start in Uganda with Uganda shillings.</Text>
      <ActionButton title="Save business" onPress={()=>void createWorkspace()} loading={busy}/>
    </FormModal>
    <FormModal visible={productModal} title="Add a product" subtitle="Add a catalogue item and its opening quantity." onClose={()=>setProductModal(false)}>
      <Field label="PRODUCT NAME" value={pName} onChangeText={setPName} placeholder="e.g. Maize flour"/>
      <Field label="PRODUCT CODE (OPTIONAL)" value={pSku} onChangeText={setPSku} placeholder="Leave blank and XiAV will make one" autoCapitalize="characters"/>
      <Field label="CATEGORY (OPTIONAL)" value={pCategory} onChangeText={setPCategory} placeholder="Food products"/>
      <View style={s.two}><View style={{flex:1}}><Field label="UNIT" value={pUnit} onChangeText={setPUnit} placeholder="kg / bag / piece"/></View><View style={{flex:1}}><Field label="SELLING PRICE" value={pPrice} onChangeText={setPPrice} placeholder="0" keyboardType="decimal-pad"/></View></View><Field label="COST PRICE (OPTIONAL)" value={pCost} onChangeText={setPCost} placeholder="Leave blank if unknown" keyboardType="decimal-pad"/>
      <View style={s.two}><View style={{flex:1}}><Field label="REORDER LEVEL" value={pReorder} onChangeText={setPReorder} keyboardType="decimal-pad" placeholder="0"/></View><View style={{flex:1}}><Field label="OPENING STOCK" value={pOpening} onChangeText={setPOpening} keyboardType="decimal-pad" placeholder="0"/></View></View>
      <Text style={s.small}>Enter only stock you have counted. XiAV saves the product and that quantity together.</Text>
      <ActionButton title="Save product" onPress={()=>void addProduct()} loading={busy}/>
    </FormModal>
    <FormModal visible={customerModal} title="Add a customer" subtitle="Save contact details in this business only." onClose={()=>setCustomerModal(false)}>
      <Field label="CUSTOMER NAME" value={cName} onChangeText={setCName} placeholder="Customer or contact name"/>
      <Field label="BUSINESS NAME (OPTIONAL)" value={cBusiness} onChangeText={setCBusiness} placeholder="Business or organisation"/>
      <Field label="PHONE (OPTIONAL)" value={cPhone} onChangeText={setCPhone} placeholder="e.g. 07…" keyboardType="phone-pad"/>
      <Field label="EMAIL (OPTIONAL)" value={cEmail} onChangeText={setCEmail} placeholder="customer@example.com" keyboardType="email-address" autoCapitalize="none"/>
      <ActionButton title="Save customer" onPress={()=>void addCustomer()} loading={busy}/>
    </FormModal>
    <FormModal visible={receiptModal} title="Record received stock" subtitle={receiptProduct?.name??""} onClose={()=>setReceiptModal(false)}>
      <Field label={"QUANTITY RECEIVED ("+(receiptProduct?.unit??"units")+")"} value={receiptQty} onChangeText={setReceiptQty} placeholder="e.g. 20" keyboardType="decimal-pad"/>
      <Field label="NOTE (OPTIONAL)" value={receiptNote} onChangeText={setReceiptNote} placeholder="Delivery reference or note" multiline/>
      <Text style={s.small}>This records stock that has already arrived. It does not create a purchase order or pay a supplier.</Text>
      <ActionButton title="Confirm stock receipt" onPress={()=>void receiveStock()} loading={busy}/>
    </FormModal>
    <FormModal visible={orderModal} title="New sale" subtitle="Choose products and quantities. XiAV adds the total." onClose={()=>setOrderModal(false)}>
      {customers.length?<View style={{gap:8}}><Text style={s.kicker}>CUSTOMER (OPTIONAL)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}><Pressable onPress={()=>setOrderCustomer(null)} style={[s.choice,!orderCustomer&&s.choiceOn]}><Text style={s.choiceText}>None</Text></Pressable>{customers.map(c=><Pressable key={c.id} onPress={()=>setOrderCustomer(c.id)} style={[s.choice,orderCustomer===c.id&&s.choiceOn]}><Text style={s.choiceText}>{c.name}</Text></Pressable>)}</ScrollView></View>:null}
      <Text style={s.kicker}>PRODUCTS & QUANTITIES</Text>
      {products.map(p=><View key={p.id} style={s.orderPick}><View style={{flex:1}}><Text style={s.strong}>{p.name}</Text><Text style={s.small}>{money(Number(p.selling_price),workspace?.default_currency)} · {stock[p.id]??0} {p.unit} recorded</Text></View><TextInput style={s.qty} value={orderQty[p.id]??""} onChangeText={v=>setOrderQty(old=>({...old,[p.id]:v}))} placeholder="Qty" placeholderTextColor={palette.subtle} keyboardType="decimal-pad"/></View>)}
      <Field label="ORDER NOTE (OPTIONAL)" value={orderNote} onChangeText={setOrderNote} placeholder="Delivery details or customer request" multiline/>
      <Text style={s.small}>Saving a sale does not take payment or change stock until you confirm it.</Text>
      <ActionButton title="Save sale" onPress={()=>void createOrder()} loading={busy}/>
    </FormModal>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  app:{flex:1,backgroundColor:palette.background},auth:{flex:1,backgroundColor:palette.background},
  authScroll:{flexGrow:1,justifyContent:"center",paddingHorizontal:22,paddingVertical:28,gap:22},
  authHero:{alignItems:"center",gap:14},authHeadline:{color:palette.text,fontSize:29,lineHeight:36,fontWeight:"800",textAlign:"center",letterSpacing:-0.7},
  authIntro:{color:palette.muted,fontSize:13,lineHeight:21,textAlign:"center",maxWidth:330},
  authPanel:{padding:19,gap:14},authTitle:{color:palette.text,fontSize:21,fontWeight:"800"},
  googleButton:{minHeight:48,borderRadius:12,borderWidth:1,borderColor:"#D8E1EB",backgroundColor:"#F8FAFC",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:10,paddingHorizontal:14},
  googleButtonPressed:{opacity:0.86},googleButtonDisabled:{opacity:0.65},googleMark:{color:"#4285F4",fontSize:18,fontWeight:"900"},googleButtonText:{color:"#10233B",fontSize:13,fontWeight:"800"},authDivider:{color:palette.subtle,fontSize:9,fontWeight:"900",letterSpacing:1,textAlign:"center",marginTop:1},
  switchAuth:{alignItems:"center",paddingVertical:5},
  footer:{color:palette.subtle,fontSize:8,fontWeight:"800",letterSpacing:0.8,textAlign:"center"},
  muted:{color:palette.muted,fontSize:12,lineHeight:18},message:{color:palette.amber,fontSize:12,lineHeight:18},
  setup:{flex:1,justifyContent:"center",alignItems:"center",padding:28,gap:18},loading:{flex:1,justifyContent:"center",alignItems:"center",gap:12,backgroundColor:palette.background},
  appHeader:{minHeight:66,borderBottomWidth:1,borderBottomColor:palette.line,paddingHorizontal:15,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  header:{minHeight:66,borderBottomWidth:1,borderBottomColor:palette.line,paddingHorizontal:15,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  brand:{flexDirection:"row",alignItems:"center",gap:8},brandName:{color:palette.text,fontSize:18,fontWeight:"900"},brandTag:{color:palette.subtle,fontSize:7,fontWeight:"800",letterSpacing:1},
  workspaceButton:{minHeight:43,flexDirection:"row",alignItems:"center",gap:7,backgroundColor:palette.surface,borderWidth:1,borderColor:palette.line,borderRadius:12,paddingHorizontal:9},
  dot:{width:7,height:7,borderRadius:4,backgroundColor:palette.cyan},kicker:{color:palette.subtle,fontSize:8,fontWeight:"900",letterSpacing:0.9},
  workspaceText:{color:palette.text,fontSize:11,fontWeight:"700"},chevron:{color:palette.muted,fontSize:16},
  notice:{marginHorizontal:12,marginTop:8,padding:10,borderRadius:10,borderWidth:1,borderColor:"rgba(243,195,107,.25)",backgroundColor:"rgba(243,195,107,.1)",flexDirection:"row",alignItems:"center",gap:8},
  noticeText:{flex:1,color:"#F4DDA9",fontSize:11,lineHeight:16},sync:{minHeight:25,paddingHorizontal:17,flexDirection:"row",alignItems:"center",gap:7},
  main:{flex:1},tabBar:{minHeight:67,backgroundColor:"#081629",borderTopWidth:1,borderTopColor:palette.line,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:3},
  tab:{flex:1,minHeight:58,alignItems:"center",justifyContent:"center",gap:3},tabGlyph:{color:palette.subtle,fontSize:19},tabOn:{color:palette.cyan},
  tabText:{color:palette.subtle,fontSize:9,fontWeight:"700"},tabTextOn:{color:palette.text},
  intro:{gap:6,marginTop:5},eyebrow:{color:palette.cyan,fontSize:9,fontWeight:"900",letterSpacing:1.2},pageTitle:{color:palette.text,fontSize:29,fontWeight:"900",letterSpacing:-0.8},
  stats:{flexDirection:"row",flexWrap:"wrap",gap:8},row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},
  cardTitle:{color:palette.text,fontSize:15,fontWeight:"800"},strong:{color:palette.text,fontSize:12,fontWeight:"800"},
  small:{color:palette.subtle,fontSize:10,lineHeight:16},listRow:{flexDirection:"row",alignItems:"center",gap:10,padding:12,borderRadius:13,borderWidth:1,borderColor:palette.line,backgroundColor:palette.surface},
  link:{color:palette.cyan,fontSize:11,fontWeight:"800"},orderRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:10,paddingVertical:12,borderBottomWidth:1,borderBottomColor:palette.line},
  search:{minHeight:45,paddingHorizontal:13,borderRadius:12,borderWidth:1,borderColor:palette.line,backgroundColor:palette.surface,color:palette.text,fontSize:12},
  stockNumber:{color:palette.text,fontSize:21,fontWeight:"900"},customer:{flexDirection:"row",alignItems:"center",gap:12},avatar:{width:38,height:38,borderRadius:13,backgroundColor:"rgba(57,137,245,.17)",alignItems:"center",justifyContent:"center"},avatarText:{color:palette.blueLight,fontSize:16,fontWeight:"900"},
  two:{flexDirection:"row",gap:10},backdrop:{flex:1,backgroundColor:"rgba(1,8,17,.78)",justifyContent:"flex-end"},modalKeyboard:{width:"100%",maxHeight:"94%"},
  modal:{backgroundColor:palette.surface,borderTopLeftRadius:23,borderTopRightRadius:23,borderWidth:1,borderColor:palette.line,paddingHorizontal:18,paddingTop:20,paddingBottom:25,maxHeight:"100%"},
  modalHeader:{flexDirection:"row",alignItems:"flex-start",gap:10,marginBottom:12},modalTitle:{color:palette.text,fontSize:19,fontWeight:"900"},close:{color:palette.muted,fontSize:25},
  workspaceOption:{flexDirection:"row",alignItems:"center",gap:10,padding:11,borderRadius:12,borderWidth:1,borderColor:palette.line,backgroundColor:palette.background},
  workspaceSelected:{borderColor:palette.cyan,backgroundColor:"rgba(72,213,213,.06)"},choice:{paddingHorizontal:12,paddingVertical:9,borderRadius:99,borderWidth:1,borderColor:palette.line,backgroundColor:palette.background},
  choiceOn:{borderColor:palette.cyan,backgroundColor:"rgba(72,213,213,.12)"},choiceText:{color:palette.text,fontSize:10,fontWeight:"700"},
  orderPick:{flexDirection:"row",alignItems:"center",gap:12,padding:10,borderRadius:11,borderWidth:1,borderColor:palette.line,backgroundColor:palette.background},
  qty:{width:68,minHeight:42,borderRadius:10,borderWidth:1,borderColor:palette.line,backgroundColor:palette.surface,color:palette.text,textAlign:"center",fontSize:13}
});
