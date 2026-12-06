// Meta форматындагы webhookту локалдык серверге жөнөтүп текшерет
const post = (body) => fetch("http://localhost:3000/api/whatsapp/webhook", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}).then((r) => r.json());

const msg = { object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: {
  messaging_product: "whatsapp", metadata: { phone_number_id: "PNID" },
  contacts: [{ wa_id: "996777888999", profile: { name: "Нурлан" } }],
  messages: [{ from: "996777888999", id: "wamid.TEST1", timestamp: "1", type: "text", text: { body: "Салам, медициналык халат барбы?" } }],
} }] }] };
console.log("кардар:", await post(msg));
console.log("дубликат:", await post(msg));
await new Promise((r) => setTimeout(r, 15000));
const echo = { object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "smb_message_echoes", value: {
  message_echoes: [{ from: "996XXX", to: "996777888999", id: "wamid.ECHO1", type: "text", text: { body: "Нурлан байке, мен өзүм жазып жатам 🙂" } }],
} }] }] };
console.log("менеджер телефондон:", await post(echo));
