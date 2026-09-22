# Washing Machine Web 2026

Web dashboard for dormitory washing-machine operations — owners monitor revenue and machines; admins manage owners, dorms, and washers.

**Washing Machine Web 2026** เป็นเว็บแอปพลิเคชันสำหรับบริหารระบบเครื่องซักผ้าอัตโนมัติในหอพัก ออกแบบมาให้ผู้เกี่ยวข้องฝั่งธุรกิจ (เจ้าของเครื่อง / ผู้ดูแลระบบ) ติดตามสถานะเครื่อง รายได้ และการแจ้งซ่อมได้แบบเรียลไทม์

โปรเจกต์นี้เป็น **ฝั่งเว็บสำหรับเจ้าของและแอดมิน** (`owner-site`) ไม่ใช่แอปของผู้เช่าที่ใช้เครื่องโดยตรง — โฟกัสที่การมอนิเตอร์ วิเคราะห์รายได้ และดูแลการดำเนินงานของเครื่องซักผ้าในหอพัก

## Roles

| Role | Responsibilities |
|------|------------------|
| **Owner** | ดูแดชบอร์ดรายได้ สถานะเครื่องในหอของตน จัดการข้อมูลเครื่อง/หอพัก รับและปิดงานแจ้งซ่อม ดูประวัติการใช้งาน |
| **Admin** | บริหารภาพรวมทั้งระบบ — สร้าง/แก้ไข Owner, หอพัก, เครื่องซักผ้า และบัญชีผู้ดูแล |

## Features

- Real-time washer status (available / busy / maintenance / offline)
- Revenue analytics by day, month, and year with charts
- Report handling from end users, with status updates
- Usage history for washers under owned dormitories
- Hierarchical management: Owner → Dormitory → Washer (multi-dorm ownership supported)
- Authentication via Firebase Auth (email/password, Google) with Owner / Admin role separation

## Tech Stack

- [Next.js](https://nextjs.org) (App Router)
- React & TypeScript
- Tailwind CSS
- Firebase (Auth, Firestore, Storage)
- Recharts

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

Configure Firebase credentials in the environment / Firebase config used by `src/lib/firebase.ts` before running.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build |
| `npm start` | Start production server |
| `npm run lint` | Run ESLint |
