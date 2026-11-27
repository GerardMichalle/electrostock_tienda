import bcrypt from "bcryptjs";
import { z } from "zod";

const COST = 10;

// Hash de una cadena que nadie usa. Cuando el correo no existe se compara
// contra este hash, para que el login tarde lo mismo exista o no la cuenta
// (si no, se puede adivinar qué correos son de administradores).
export const DUMMY_HASH = bcrypt.hashSync("cuenta-inexistente-amytronics", COST);

export const hashPassword = (password: string) => bcrypt.hash(password, COST);

/** Las contraseñas más probadas por atacantes (que pasan las otras reglas). */
const COMMON = new Set([
  "admin1234",
  "admin12345",
  "password1",
  "password123",
  "contraseña1",
  "contrasena1",
  "contrasena123",
  "qwerty123",
  "abc12345",
  "abcd1234",
  "1234abcd",
  "12345678a",
  "a12345678",
  "amytronics1",
  "amytronics123",
  "electrostock1",
  "electrostock123",
]);

/** Regla única para contraseñas nuevas (cuenta propia, usuarios y seed). */
export const newPasswordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres.")
  // bcrypt solo usa los primeros 72 bytes
  .max(72, "La contraseña es demasiado larga (máximo 72 caracteres).")
  .refine((p) => /\p{L}/u.test(p) && /\d/.test(p), {
    message: "La contraseña debe combinar letras y números.",
  })
  .refine((p) => !COMMON.has(p.toLowerCase()), {
    message: "Esa contraseña es muy común. Elige otra.",
  });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Correo inválido.")
  .max(160, "El correo es demasiado largo.");
