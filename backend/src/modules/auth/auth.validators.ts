import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(10, 'Le mot de passe doit contenir au moins 10 caractères')
  .max(128)
  .regex(/[a-zA-Z]/, 'Le mot de passe doit contenir une lettre')
  .regex(/[0-9]/, 'Le mot de passe doit contenir un chiffre');

export const registerSchema = z.object({
  email: z.string().email('Email invalide').max(190),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/, 'Pseudo invalide'),
  password: passwordSchema,
  displayName: z.string().min(2).max(80),
});

export const loginSchema = z.object({
  identifier: z.string().min(1), // email ou username
  password: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().min(10),
});
