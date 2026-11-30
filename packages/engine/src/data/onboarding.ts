export const mykoQuestions = [
  "¿Cuál es tu rol?",
  "¿Cuál es el problema que más se repite en tu día?",
  "¿Qué chats y archivos mueven tu día?",
];

export const sampleAnswers = [
  "Jefa de operaciones",
  "Pedidos prometidos sin stock",
  "El grupo de pedidos de WhatsApp y el Excel de stock",
];

export const mykoAgentMessage =
  "Según tu rol, abro solo a Bolete. Los demás agentes quedan cerrados por ahora.";

export const agents = [
  { name: "Bolete", active: true },
  { name: "Otros agentes de Mycelium", active: false },
];

export const sampleFiles = { chat: "andina-chat.txt", stock: "andina-stock.csv" };

export const neverAsks = [
  "Claves tributarias",
  "Acceso al banco",
  "Márgenes",
  "Teléfonos personales del equipo",
];

export const sourceNodes = [
  { name: "Pedidos", source: "Planilla de pedidos", owner: "Dueña: Rosa", x: 22, y: 20 },
  { name: "Stock", source: "Excel de stock", owner: "Dueño: Almacén", x: 78, y: 20 },
  { name: "Proveedores", source: "WhatsApp proveedores", owner: "Dueño: Compras", x: 80, y: 64 },
  { name: "Rutas", source: "WhatsApp choferes", owner: "Dueño: Logística", x: 50, y: 84 },
  { name: "Reglas informales", source: "WhatsApp clientes", owner: "Dueño: Ventas", x: 20, y: 64 },
];

export const onboardingStepLabels = [
  "Myko te pregunta",
  "Conecta tus fuentes",
  "Mapa de fuentes",
  "Resumen",
];
