export const currentUser = {
  name: "Rosa",
  role: "Operaciones",
  company: "Distribuidora Andina",
};

export const navItems = [
  { title: "Inicio", to: "/inicio" },
  { title: "Radiografía del día uno", to: "/radiografia" },
  { title: "Pedidos en riesgo", to: "/pedidos" },
  { title: "Clientes", to: "/clientes" },
  { title: "Historial", to: "/historial" },
  { title: "Reglas de clientes", to: "/reglas" },
  { title: "Fuentes", to: "/fuentes" },
] as const;

export const principles = [
  "Cada respuesta cita su fuente",
  "Las acciones esperan tu aprobación",
  "La memoria es de la empresa",
];
