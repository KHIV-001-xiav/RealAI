import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./src/lib/supabase";
import { VoiceAssistant } from "./src/components/voice-assistant";
import { StorefrontManager } from "./src/components/storefront-manager";
import { TradeNetwork } from "./src/components/trade-network";
import { ActionButton, Badge, BrandMark, BrandLogo, EmptyState, Field, PageScroll, Panel, SectionTitle, StatCard, palette } from "./src/components/ui";

type Tab = "today" | "stock" | "orders" | "customers" | "storefront" | "trade" | "settings";
type Workspace = { id:string; name:string; slug:string; country_code:string; default_currency:string; role:string };
type Product = { id:string; name:string; sku:string; category:string|null; unit:string; selling_price:number; reorder_level:number };
type Customer = { id:string; name:string; business_name:string|null; phone:string|null; email:string|null };
type Order = { id:string; order_number:string; customer_id:string|null; status:string; payment_status:string; total_amount:number; currency:string; created_at:string };
const tabs:Array<{key:Tab;label:string;glyph:string}> = [
  {key:"today",label:"Today",glyph:"⌂"},{key:"stock",label:"Stock",glyph:"▦"},
  {key:"orders",label:"Orders",glyph:"↗"},{key:"customers",label:"Customers",glyph:"♙"},
  {key:"storefront",label:"Store",glyph:"◇"},{key:"trade",label:"Trade",glyph:"⇄"},{key:"settings",label:"Settings",glyph:"⚙"}
];
const uid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r=Math.floor(Math.random()*16); return (c==="x"?r:(r&3)|8).toString(16); });
const money = (n:number,c="UGX") => c+" "+Math.round(Number(n)||0).toLocaleString("en-UG");
const dateLabel = (s:string) => { const d=new Date(s); return Number.isNaN(d.getTime())?"Recently":d.toLocaleDateString("en-UG",{day:"numeric",month:"short"}); };
const canWrite = (role:string) => ["owner","admin","manager","staff"].includes(role);
const canManage = (role:string) => ["owner","admin","manager"].includes(role);

function AuthScreen() {
  const [mode,setMode]=useState<"login"|"signup">("login");
  const [name,setName]=useState(""); const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
  const submit=async()=>{
    setMessage("");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setMessage("Enter a valid email address.");
    if(password.length<8) return setMessage("Your password must contain at least 8 characters.");
    if(mode==="signup"&&name.trim().length<2) return setMessage("Enter your name.");
    setBusy(true);
    try {
      if(mode==="login") { const {error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password}); if(error)setMessage(error.message); }
      else {
        const {data,error}=await supabase.auth.signUp({email:email.trim().toLowerCase(),password,options:{data:{display_name:name.trim()},emailRedirectTo:"xiav://auth/callback"}});
        if(error)setMessage(error.message); else if(!data.session)setMessage("Account created. Check your email to confirm it, then return to XiAV and sign in.");
      }
    } catch { setMessage("XiAV could not sign in. Check your connection and try again."); } finally {setBusy(false);}
  };
  return <SafeAreaView style={s.auth}>
    <StatusBar barStyle="light-content"/>
    <ScrollView contentContainerStyle={s.authScroll} keyboardShouldPersistTaps="handled">
      <View style={s.authHero}><BrandLogo width={220}/><Badge tone="green">YOUR BUSINESS, CONNECTED</Badge>
        <Text style={s.authHeadline}>Clarity for today.{"\n"}A stronger business tomorrow.</Text>
        <Text style={s.authIntro}>Customers, stock and orders in one trusted workspace. Built for the way African businesses work.</Text>
      </View>
      <Panel style={s.authPanel}>
        <Text style={s.authTitle}>{mode==="login"?"Welcome back":"Create your XiAV account"}</Text>
        <Text style={s.muted}>{mode==="login"?"Sign in to continue to your business.":"Start with one account. Add your business workspace next."}</Text>
        {mode==="signup"?<Field label="YOUR NAME" value={name} onChangeText={setName} placeholder="Your name"/>:null}
        <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none"/>
        <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none"/>
        {message?<Text style={s.message}>{message}</Text>:null}
        <ActionButton title={mode==="login"?"Sign in to XiAV":"Create account"} onPress={submit} loading={busy}/>
        <Pressable onPress={()=>{setMode(mode==="login"?"signup":"login");setMessage("");}} style={s.switchAuth}>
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
  const [tab,setTab]=useState<Tab>("today"); const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [workspace,setWorkspace]=useState<Workspace|null>(null); const [workspaceLoading,setWorkspaceLoading]=useState(false);
  const [loading,setLoading]=useState(false); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState("");
  const [products,setProducts]=useState<Product[]>([]); const [customers,setCustomers]=useState<Customer[]>([]);
  const [orders,setOrders]=useState<Order[]>([]); const [stock,setStock]=useState<Record<string,number>>({});
  const [query,setQuery]=useState(""); const [switcher,setSwitcher]=useState(false); const [workspaceModal,setWorkspaceModal]=useState(false);
  const [productModal,setProductModal]=useState(false); const [customerModal,setCustomerModal]=useState(false);
  const [receiptModal,setReceiptModal]=useState(false); const [orderModal,setOrderModal]=useState(false);
  const [workspaceName,setWorkspaceName]=useState(""); const [pName,setPName]=useState(""); const [pSku,setPSku]=useState("");
  const [pCategory,setPCategory]=useState(""); const [pUnit,setPUnit]=useState("piece"); const [pPrice,setPPrice]=useState(""); const [pCost,setPCost]=useState("");
  const [pReorder,setPReorder]=useState("0"); const [pOpening,setPOpening]=useState("0");
  const [cName,setCName]=useState(""); const [cBusiness,setCBusiness]=useState(""); const [cPhone,setCPhone]=useState(""); const [cEmail,setCEmail]=useState("");
  const [receiptProduct,setReceiptProduct]=useState<Product|null>(null); const [receiptQty,setReceiptQty]=useState(""); const [receiptNote,setReceiptNote]=useState("");
  const [orderCustomer,setOrderCustomer]=useState<string|null>(null); const [orderNote,setOrderNote]=useState(""); const [orderQty,setOrderQty]=useState<Record<string,string>>({});

  useEffect(()=>{
    const {data:listener}=supabase.auth.onAuthStateChange((_event,next)=>{setSession(next);setReady(true);});
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setReady(true);}).catch(()=>setReady(true));
    return ()=>listener.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    const handle=async(url:string|null|undefined)=>{if(!url)return;try{const code=new URL(url).searchParams.get("code");if(code){const {error}=await supabase.auth.exchangeCodeForSession(code);if(error)setNotice("Email confirmation could not be completed. Please open the confirmation link again.");}}catch{/* unrelated app links */}};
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
      const list:Workspace[]=(orgs??[]).map(x=>({...x,role:roles.get(x.id)??"member"}));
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
      const [p,c,o]=await Promise.all([
        supabase.from("products").select("id,name,sku,category,unit,selling_price,reorder_level").eq("organization_id",id).eq("is_active",true).order("name").limit(500),
        supabase.from("customers").select("id,name,business_name,phone,email").eq("organization_id",id).eq("is_active",true).order("name").limit(500),
        supabase.from("orders").select("id,order_number,customer_id,status,payment_status,total_amount,currency,created_at").eq("organization_id",id).order("created_at",{ascending:false}).limit(200)
      ]);
      const failure=[p,c,o].find(x=>x.error);if(failure?.error)throw failure.error;
      const movements:{product_id:string;quantity_delta:number}[]=[];
      for(let offset=0;;offset+=1000){
        const page=await supabase.from("stock_movements").select("id,created_at,product_id,quantity_delta").eq("organization_id",id).order("created_at",{ascending:true}).order("id",{ascending:true}).range(offset,offset+999);
        if(page.error)throw page.error;
        const rows=page.data??[];
        movements.push(...rows.map(row=>({product_id:row.product_id,quantity_delta:Number(row.quantity_delta)})));
        if(rows.length<1000)break;
      }
      setProducts((p.data??[]) as Product[]);setCustomers((c.data??[]) as Customer[]);setOrders((o.data??[]) as Order[]);
      const quantities:Record<string,number>={};for(const row of movements)quantities[row.product_id]=(quantities[row.product_id]??0)+Number(row.quantity_delta);
      setStock(quantities);
    }catch{setNotice("XiAV could not refresh this business's records. Your data has not been changed.");}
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
      if(error)throw error;setWorkspaceModal(false);setWorkspaceName("");await refreshWorkspaces();setNotice("Business workspace created.");
    }catch{setNotice("Could not create the workspace. Check your name and account access.");}finally{setBusy(false);}
  };
  const addProduct=async()=>{
    if(!workspace||!session?.user.id)return;
    const price=Number(pPrice),cost=pCost.trim()===""?null:Number(pCost),reorder=Number(pReorder||0),opening=Number(pOpening||0);
    const name=pName.trim(),sku=pSku.trim(),category=pCategory.trim(),unit=pUnit.trim()||"unit";
    if(name.length<2||name.length>180||!sku||sku.length>80||pPrice.trim()===""||!Number.isFinite(price)||price<0||(cost!==null&&(!Number.isFinite(cost)||cost<0))||category.length>100||unit.length>24||!Number.isFinite(reorder)||reorder<0||!Number.isFinite(opening)||opening<0||opening>1_000_000_000||Math.round(opening*1000)!==opening*1000){
      setNotice("Check the product name, SKU, selling price, category, unit, reorder level and opening stock.");return;
    }
    if(!canManage(workspace.role)){setNotice("Only owners, administrators and managers can add products.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("create_product_with_opening_stock",{
        p_organization_id:workspace.id,
        p_sku:sku,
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
      setProductModal(false);setPName("");setPSku("");setPCategory("");setPUnit("piece");setPPrice("");setPCost("");setPReorder("0");setPOpening("0");
      await refreshData();setNotice(msg);
    }catch(error){
      const code=typeof error==="object"&&error!==null&&"code" in error?String((error as {code?:unknown}).code??""):"";
      if(code==="23505")setNotice("That SKU is already in use. Choose another code; no product or stock was saved.");
      else if(code==="42501")setNotice("Your workspace role does not allow product creation.");
      else setNotice("The product was not saved. Check the details and try again. Product and opening stock are saved together, so a failed transaction leaves neither record.");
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
      await refreshData();setNotice("Order "+order.order_number+" confirmed. Stock was updated from the sold quantities.");
    }catch(error){
      const message=typeof error==="object"&&error!==null&&"message" in error?String((error as {message?:unknown}).message??""):"";
      setNotice(message||"XiAV could not confirm that order. Stock was not assumed to have changed.");
    }finally{setBusy(false);}
  };
  const signOut=async()=>{const {error}=await supabase.auth.signOut();if(error)setNotice("Sign-out could not be completed. Try again.");else setNotice("");};

  if(!isSupabaseConfigured)return <SafeAreaView style={s.auth}><StatusBar barStyle="light-content"/><View style={s.setup}><BrandLogo width={210}/><Text style={s.authTitle}>Connect XiAV to its business data</Text><Text style={s.muted}>Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to apps/mobile/.env. Use a publishable key only. Never put a secret or service-role key in a phone app.</Text></View></SafeAreaView>;
  if(!ready)return <SafeAreaView style={s.loading}><ActivityIndicator color={palette.cyan} size="large"/><Text style={s.muted}>Preparing your secure workspace…</Text></SafeAreaView>;
  if(!session)return <AuthScreen/>;

  const today=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>BUSINESS COMMAND CENTRE</Text><Text style={s.pageTitle}>Good morning.</Text><Text style={s.muted}>Here is what is happening in {workspace?.name??"your business"}.</Text></View>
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
    />
    <View style={s.stats}><StatCard label="PRODUCTS" value={products.length} detail="Active catalogue"/><StatCard label="CUSTOMERS" value={customers.length} detail="Active relationships" tone="cyan"/><StatCard label="ORDERS" value={orders.length} detail="Recorded orders" tone="green"/><StatCard label="LOW STOCK" value={lowStock.length} detail="At or below reorder level" tone="amber"/></View>
    <Panel><View style={s.row}><Text style={s.cardTitle}>Business snapshot</Text><Badge tone="green">Connected</Badge></View><Text style={s.muted}>Your business records are available in one private workspace.</Text><View style={s.row}><Text style={s.muted}>Units in stock</Text><Text style={s.strong}>{Object.values(stock).reduce((a,b)=>a+b,0).toLocaleString("en-UG")}</Text></View><View style={s.row}><Text style={s.muted}>Unpaid orders</Text><Text style={s.strong}>{orders.filter(o=>o.payment_status!=="paid").length}</Text></View></Panel>
    <SectionTitle title="Needs attention" detail="Products that may need a refill."/>
    {lowStock.length?lowStock.slice(0,5).map(p=><Pressable key={p.id} style={s.listRow} onPress={()=>setTab("stock")}><View style={{flex:1}}><Text style={s.strong}>{p.name}</Text><Text style={s.small}>{p.sku} · Reorder at {p.reorder_level} {p.unit}</Text></View><Badge tone="amber">{stock[p.id]??0} left</Badge></Pressable>):<Panel><Text style={s.strong}>No low-stock alerts</Text><Text style={s.muted}>Record your opening quantities and reorder levels to activate stock alerts.</Text></Panel>}
    <SectionTitle title="Recent orders" detail="Your latest order records." action={<Pressable onPress={()=>setTab("orders")}><Text style={s.link}>View all</Text></Pressable>}/>
    {orders.slice(0,4).map(o=><View key={o.id} style={s.orderRow}><View style={{flex:1}}><Text style={s.strong}>{o.order_number}</Text><Text style={s.small}>{dateLabel(o.created_at)} · {o.payment_status}</Text></View><View style={{alignItems:"flex-end",gap:5}}><Text style={s.strong}>{money(Number(o.total_amount),o.currency)}</Text><Badge tone={o.status==="completed"?"green":"blue"}>{o.status}</Badge></View></View>)}
  </PageScroll>;

  const stockPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>PRODUCTS & INVENTORY</Text><Text style={s.pageTitle}>Stock</Text><Text style={s.muted}>Know what you have, what is moving and what needs a refill.</Text></View>
    <View style={s.stats}><StatCard label="PRODUCTS" value={products.length} detail="Active catalogue"/><StatCard label="LOW STOCK" value={lowStock.length} detail="Needs review" tone="amber"/></View>
    {canManage(workspace?.role??"")?<ActionButton title="+ Add a product" onPress={()=>setProductModal(true)}/>:null}
    <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Search products or SKU" placeholderTextColor={palette.subtle}/>
    {shownProducts.length?shownProducts.map(p=>{const q=stock[p.id]??0;const low=q<=Number(p.reorder_level??0);return <Panel key={p.id}>
      <View style={s.row}><View style={{flex:1}}><Text style={s.strong}>{p.name}</Text><Text style={s.small}>{p.sku}{p.category?" · "+p.category:""}</Text></View><Badge tone={low?"amber":"green"}>{low?"Low stock":"In stock"}</Badge></View>
      <View style={s.row}><View><Text style={s.stockNumber}>{q.toLocaleString("en-UG")} <Text style={s.muted}>{p.unit}</Text></Text><Text style={s.small}>Reorder at {p.reorder_level}</Text></View><View style={{alignItems:"flex-end"}}><Text style={s.strong}>{money(Number(p.selling_price),workspace?.default_currency)}</Text><Text style={s.small}>Selling price</Text></View></View>
      {canWrite(workspace?.role??"")?<ActionButton title="Record received stock" onPress={()=>openReceipt(p)} variant="secondary" compact/>:null}
    </Panel>}):<Panel><EmptyState title={query?"No matching products":"Your catalogue is ready"} detail={query?"Try a different search.":"Add a product, set its price and record the quantity you already have."} action={canManage(workspace?.role??"")?<ActionButton title="Add a product" onPress={()=>setProductModal(true)}/>:undefined}/></Panel>}
  </PageScroll>;

  const ordersPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>SALES WORKFLOW</Text><Text style={s.pageTitle}>Orders</Text><Text style={s.muted}>Create and review orders. New orders remain drafts until your team acts on them.</Text></View>
    <View style={s.stats}><StatCard label="ALL ORDERS" value={orders.length} detail="Recorded in this business"/><StatCard label="UNPAID" value={orders.filter(o=>o.payment_status!=="paid").length} detail="Payment status separate" tone="amber"/></View>
    {canWrite(workspace?.role??"")&&products.length?<ActionButton title="+ Create draft order" onPress={()=>setOrderModal(true)}/>:null}
    {orders.length?orders.map(o=><Panel key={o.id}><View style={s.row}><View style={{flex:1}}><Text style={s.strong}>{o.order_number}</Text><Text style={s.small}>{dateLabel(o.created_at)} · {customers.find(c=>c.id===o.customer_id)?.name??"No customer selected"}</Text></View><Text style={s.strong}>{money(Number(o.total_amount),o.currency)}</Text></View><View style={s.row}><Badge tone={o.status==="fulfilled"?"green":"blue"}>{o.status}</Badge><Badge tone={o.payment_status==="paid"?"green":"amber"}>{o.payment_status}</Badge></View>{(o.status==="draft"||o.status==="processing")&&canWrite(workspace?.role??"")?<ActionButton title="Confirm sale and update stock" onPress={()=>void confirmOrder(o)} variant="secondary" compact/>:null}</Panel>):<Panel><EmptyState title="No orders yet" detail={products.length?"Create a draft order when a customer is ready to buy.":"Add products first, then create a draft order."} action={products.length&&canWrite(workspace?.role??"")?<ActionButton title="Create draft order" onPress={()=>setOrderModal(true)}/>:undefined}/></Panel>}
    <Text style={s.small}>A draft order does not change stock. Confirming a sale reduces stock, or stops if there is not enough.</Text>
  </PageScroll>;

  const customersPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>RELATIONSHIPS</Text><Text style={s.pageTitle}>Customers</Text><Text style={s.muted}>Keep useful customer details in one private business workspace.</Text></View>
    <View style={s.stats}><StatCard label="ACTIVE CUSTOMERS" value={customers.length} detail="In this workspace" tone="cyan"/></View>
    {canWrite(workspace?.role??"")?<ActionButton title="+ Add customer" onPress={()=>setCustomerModal(true)}/>:null}
    <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Search by name, business or phone" placeholderTextColor={palette.subtle}/>
    {shownCustomers.length?shownCustomers.map(c=><Panel key={c.id} style={s.customer}><View style={s.avatar}><Text style={s.avatarText}>{c.name.slice(0,1).toUpperCase()}</Text></View><View style={{flex:1,gap:3}}><Text style={s.strong}>{c.name}</Text>{c.business_name?<Text style={s.small}>{c.business_name}</Text>:null}{c.phone?<Text style={s.small}>{c.phone}</Text>:null}{c.email?<Text style={s.small}>{c.email}</Text>:null}</View></Panel>):<Panel><EmptyState title={query?"No matching customers":"Build your customer book"} detail={query?"Try another search.":"Add customer details to make future orders easier to record."} action={canWrite(workspace?.role??"")?<ActionButton title="Add customer" onPress={()=>setCustomerModal(true)}/>:undefined}/></Panel>}
  </PageScroll>;

  const settingsPage=()=> <PageScroll>
    <View style={s.intro}><Text style={s.eyebrow}>ACCOUNT & WORKSPACE</Text><Text style={s.pageTitle}>Settings</Text><Text style={s.muted}>Your account and business access.</Text></View>
    <Panel><Text style={s.kicker}>SIGNED IN AS</Text><Text style={s.cardTitle}>{session.user.email??"XiAV account"}</Text><Text style={s.muted}>Your business data is protected by workspace membership and database access rules.</Text></Panel>
    <Panel><Text style={s.kicker}>ACTIVE WORKSPACE</Text><Text style={s.cardTitle}>{workspace?.name??"No business selected"}</Text><Text style={s.muted}>{workspace?workspace.country_code+" · "+workspace.default_currency+" · "+workspace.role:"Create a workspace to begin."}</Text><ActionButton title="Switch business" onPress={()=>setSwitcher(true)} variant="secondary"/><ActionButton title="Create another business" onPress={()=>setWorkspaceModal(true)} variant="quiet"/></Panel>
    <Panel><Text style={s.kicker}>TRUST BY DESIGN</Text><Text style={s.muted}>Your team controls business records. A draft order is not a payment or delivery confirmation. XiAV does not make payments or supplier commitments on your behalf.</Text></Panel>
    <ActionButton title="Sign out" onPress={()=>void signOut()} variant="danger"/>
    <Text style={s.small}>Account deletion is not yet available inside this initial build. A secure deletion and data-retention process is still required before public App Store submission.</Text>
  </PageScroll>;

  const content= !workspace
    ? <PageScroll><View style={s.intro}><Text style={s.eyebrow}>WELCOME TO XIAV</Text><Text style={s.pageTitle}>Start with your business.</Text><Text style={s.muted}>Create a private workspace for your products, customers and orders.</Text></View><Panel><EmptyState title="No business workspace yet" detail="Create a business workspace to start managing its day-to-day operations." action={<ActionButton title="Create business workspace" onPress={()=>setWorkspaceModal(true)}/>} /></Panel></PageScroll>
    : tab==="today"?today():tab==="stock"?stockPage():tab==="orders"?ordersPage():tab==="customers"?customersPage():tab==="storefront"?<StorefrontManager workspace={workspace} products={products} onChanged={refreshData}/>:tab==="trade"?<TradeNetwork workspace={workspace} products={products} stock={stock} userId={session.user.id}/>:settingsPage();

  return <SafeAreaView style={s.app}>
    <StatusBar barStyle="light-content"/>
    <View style={s.header}>
      <View style={s.brand}><BrandMark size={37}/><View><Text style={s.brandName}>XiAV</Text><Text style={s.brandTag}>BUSINESS, IN MOTION</Text></View></View>
      <Pressable style={s.workspaceButton} onPress={()=>setSwitcher(true)}><View style={s.dot}/><View style={{maxWidth:135}}><Text style={s.kicker}>WORKSPACE</Text><Text style={s.workspaceText} numberOfLines={1}>{workspace?.name??(workspaceLoading?"Loading…":"Choose business")}</Text></View><Text style={s.chevron}>⌄</Text></Pressable>
    </View>
    {notice?<Pressable style={s.notice} onPress={()=>setNotice("")}><Text style={s.noticeText}>{notice}</Text><Text style={s.close}>×</Text></Pressable>:null}
    {loading||workspaceLoading?<View style={s.sync}><ActivityIndicator color={palette.cyan}/><Text style={s.small}>Syncing your workspace…</Text></View>:null}
    <View style={s.main}>{content}</View>
    <View style={s.tabBar}>{tabs.map(t=><Pressable key={t.key} onPress={()=>{setTab(t.key);setQuery("");}} style={s.tab}><Text style={[s.tabGlyph,tab===t.key&&s.tabOn]}>{t.glyph}</Text><Text style={[s.tabText,tab===t.key&&s.tabTextOn]}>{t.label}</Text></Pressable>)}</View>

    <FormModal visible={switcher} title="Your businesses" subtitle="Switch between private workspaces." onClose={()=>setSwitcher(false)}>
      {workspaces.map(w=><Pressable key={w.id} style={[s.workspaceOption,workspace?.id===w.id&&s.workspaceSelected]} onPress={()=>{setWorkspace(w);setSwitcher(false);setTab("today");setQuery("");}}><BrandMark size={29}/><View style={{flex:1}}><Text style={s.strong}>{w.name}</Text><Text style={s.small}>{w.country_code} · {w.role}</Text></View>{workspace?.id===w.id?<Badge tone="green">Active</Badge>:null}</Pressable>)}
      <ActionButton title="Create another business" onPress={()=>{setSwitcher(false);setWorkspaceModal(true);}} variant="secondary"/>
    </FormModal>
    <FormModal visible={workspaceModal} title="Create a business workspace" subtitle="Records are private to this business and its authorised team." onClose={()=>setWorkspaceModal(false)}>
      <Field label="BUSINESS NAME" value={workspaceName} onChangeText={setWorkspaceName} placeholder="e.g. My Trading Business"/>
      <Text style={s.small}>New workspaces use Uganda and UGX defaults.</Text>
      <ActionButton title="Create workspace" onPress={()=>void createWorkspace()} loading={busy}/>
    </FormModal>
    <FormModal visible={productModal} title="Add a product" subtitle="Add a catalogue item and its opening quantity." onClose={()=>setProductModal(false)}>
      <Field label="PRODUCT NAME" value={pName} onChangeText={setPName} placeholder="e.g. Maize flour"/>
      <Field label="SKU / PRODUCT CODE" value={pSku} onChangeText={setPSku} placeholder="e.g. MF-001" autoCapitalize="characters"/>
      <Field label="CATEGORY (OPTIONAL)" value={pCategory} onChangeText={setPCategory} placeholder="Food products"/>
      <View style={s.two}><View style={{flex:1}}><Field label="UNIT" value={pUnit} onChangeText={setPUnit} placeholder="kg / bag / piece"/></View><View style={{flex:1}}><Field label="SELLING PRICE" value={pPrice} onChangeText={setPPrice} placeholder="0" keyboardType="decimal-pad"/></View></View><Field label="COST PRICE (OPTIONAL)" value={pCost} onChangeText={setPCost} placeholder="Leave blank if unknown" keyboardType="decimal-pad"/>
      <View style={s.two}><View style={{flex:1}}><Field label="REORDER LEVEL" value={pReorder} onChangeText={setPReorder} keyboardType="decimal-pad" placeholder="0"/></View><View style={{flex:1}}><Field label="OPENING STOCK" value={pOpening} onChangeText={setPOpening} keyboardType="decimal-pad" placeholder="0"/></View></View>
      <Text style={s.small}>Only enter opening stock that you have physically counted. XiAV saves the product and opening stock together.</Text>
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
    <FormModal visible={orderModal} title="Create a draft order" subtitle="Choose products and quantities. The database calculates the saved total." onClose={()=>setOrderModal(false)}>
      {customers.length?<View style={{gap:8}}><Text style={s.kicker}>CUSTOMER (OPTIONAL)</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}><Pressable onPress={()=>setOrderCustomer(null)} style={[s.choice,!orderCustomer&&s.choiceOn]}><Text style={s.choiceText}>None</Text></Pressable>{customers.map(c=><Pressable key={c.id} onPress={()=>setOrderCustomer(c.id)} style={[s.choice,orderCustomer===c.id&&s.choiceOn]}><Text style={s.choiceText}>{c.name}</Text></Pressable>)}</ScrollView></View>:null}
      <Text style={s.kicker}>PRODUCTS & QUANTITIES</Text>
      {products.map(p=><View key={p.id} style={s.orderPick}><View style={{flex:1}}><Text style={s.strong}>{p.name}</Text><Text style={s.small}>{money(Number(p.selling_price),workspace?.default_currency)} · {stock[p.id]??0} {p.unit} recorded</Text></View><TextInput style={s.qty} value={orderQty[p.id]??""} onChangeText={v=>setOrderQty(old=>({...old,[p.id]:v}))} placeholder="Qty" placeholderTextColor={palette.subtle} keyboardType="decimal-pad"/></View>)}
      <Field label="ORDER NOTE (OPTIONAL)" value={orderNote} onChangeText={setOrderNote} placeholder="Delivery details or customer request" multiline/>
      <Text style={s.small}>A draft order does not reserve stock, collect payment, send an invoice or confirm fulfilment.</Text>
      <ActionButton title="Create draft order" onPress={()=>void createOrder()} loading={busy}/>
    </FormModal>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  app:{flex:1,backgroundColor:palette.background},auth:{flex:1,backgroundColor:palette.background},
  authScroll:{flexGrow:1,justifyContent:"center",paddingHorizontal:22,paddingVertical:28,gap:22},
  authHero:{alignItems:"center",gap:14},authHeadline:{color:palette.text,fontSize:29,lineHeight:36,fontWeight:"800",textAlign:"center",letterSpacing:-0.7},
  authIntro:{color:palette.muted,fontSize:13,lineHeight:21,textAlign:"center",maxWidth:330},
  authPanel:{padding:19,gap:14},authTitle:{color:palette.text,fontSize:21,fontWeight:"800"},switchAuth:{alignItems:"center",paddingVertical:5},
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
