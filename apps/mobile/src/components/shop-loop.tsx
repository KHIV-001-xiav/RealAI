import React, { useState } from "react";
import { Linking, Text, View } from "react-native";
import { ActionButton, Field, Panel } from "./ui";
import { supabase } from "../lib/supabase";

type Workspace = { id: string; name: string; role: string };

export function ShopLoopMobile({ workspace }: { workspace: Workspace }) {
  const [supplier, setSupplier] = useState("");
  const [rider, setRider] = useState("");
  const [phone, setPhone] = useState("");
  const [notice, setNotice] = useState("");

  async function saveSupplier() {
    const { error } = await supabase.from("shop_suppliers").insert({
      organization_id: workspace.id,
      name: supplier.trim(),
      kind: "finished_goods",
    });
    setNotice(error ? "Could not save that supplier. Apply the latest database update first." : "Supplier saved.");
  }

  async function saveRider() {
    const { error } = await supabase.from("delivery_riders").insert({
      organization_id: workspace.id,
      name: rider.trim(),
      phone: phone.trim(),
    });
    setNotice(error ? "Could not save that rider. Apply the latest database update first." : "Rider saved.");
  }

  return (
    <View style={{ gap: 12 }}>
      <Panel>
        <Text style={{ color: "#F1F6FF", fontWeight: "800" }}>My suppliers</Text>
        <Field label="SUPPLIER NAME" value={supplier} onChangeText={setSupplier} placeholder="Maker or raw materials" />
        <ActionButton title="Save supplier" onPress={() => void saveSupplier()} />
      </Panel>
      <Panel>
        <Text style={{ color: "#F1F6FF", fontWeight: "800" }}>My delivery riders</Text>
        <Field label="RIDER NAME" value={rider} onChangeText={setRider} placeholder="Boda rider" />
        <Field label="PHONE" value={phone} onChangeText={setPhone} placeholder="07..." />
        <ActionButton title="Save rider" onPress={() => void saveRider()} />
        <ActionButton title="Open XiAV on the web for the map" variant="secondary" onPress={() => void Linking.openURL("https://xiav.business/dashboard/riders")} />
      </Panel>
      {notice ? <Text style={{ color: "#93A8C5" }}>{notice}</Text> : null}
    </View>
  );
}
