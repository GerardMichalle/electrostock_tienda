import { randomInt } from "crypto";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Al azar (antes salía del reloj y dos compras simultáneas chocaban). Si por
// casualidad ya existe, createOrder genera otro.
export function generateOrderNumber(): string {
  return `ES-${randomInt(0, 100_000_000).toString().padStart(8, "0")}`;
}
