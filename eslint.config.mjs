import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ใช้ FlatCompat เพื่อครอบ Config เดิมของ Next.js ให้ใช้กับ ESLint 9 ได้
const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  // โหลด Next.js Vitals และ TypeScript ผ่าน compat
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  
  // แปลง globalIgnores ของคุณให้อยู่ในรูปแบบ Object ของ Flat Config
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;