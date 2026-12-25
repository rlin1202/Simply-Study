import { z } from "zod";

/** A day such as "2026-01-15". The limits match the years that an imported file may use. */
export const daySchema = z.iso
  .date()
  .refine((day) => day >= "1900-01-01" && day <= "2199-12-31");

export const eventIdSchema = z.uuid();
