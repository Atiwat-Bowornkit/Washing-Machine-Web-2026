<p align="center">
  <img src="Docs/readme/banner.svg" alt="Sakphajao — ซักผ้าจ้าว เว็บแดชบอร์ดสำหรับเจ้าของหอพักและผู้ดูแลระบบ" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  <img src="https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase">
  <img src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel">
</p>

<p align="center">
  <a href="#-บทบาทผู้ใช้">บทบาทผู้ใช้</a> ·
  <a href="#-ภาพรวมระบบ">ภาพรวมระบบ</a> ·
  <a href="#-ความสามารถหลัก">ความสามารถหลัก</a> ·
  <a href="#-เริ่มต้นใช้งาน">เริ่มต้นใช้งาน</a> ·
  <a href="#-deploy">Deploy</a>
</p>

โปรเจกต์นี้เป็น **ฝั่งเว็บสำหรับเจ้าของและแอดมิน** (`owner-site`) ไม่ใช่แอปของผู้เช่าที่ใช้เครื่องโดยตรง — โฟกัสที่การมอนิเตอร์ วิเคราะห์รายได้ และดูแลการดำเนินงานของเครื่องซักผ้าในหอพัก

> [!NOTE]
> ใช้ Firebase โปรเจกต์เดียวกับแอปมือถือและ ESP32 — ก่อนเปลี่ยนหรือลบฟิลด์ข้อมูลใด ๆ ต้องแจ้งทีมที่เกี่ยวข้อง

## ✨ การทำงาน

<p align="center">
  <img src="Docs/readme/how-it-works.svg" alt="เข้าสู่ระบบ → ดูแดชบอร์ด → จัดการระบบ → ติดตามผล" width="100%">
</p>

## 👥 บทบาทผู้ใช้

| Role | หน้าที่ |
|------|---------|
| 🏠 **Owner** | ดูแดชบอร์ดรายได้ สถานะเครื่องในหอของตน จัดการข้อมูลเครื่อง/หอพัก รับและปิดงานแจ้งซ่อม ดูประวัติและการใช้สาธารณูปโภค |
| 🛡️ **Admin** | บริหารภาพรวมทั้งระบบ — สร้าง/แก้ไข Owner, หอพัก, เครื่องซักผ้า และบัญชีผู้ดูแล |

## 🧭 ภาพรวมระบบ

```mermaid
flowchart TB
    Owner["🏠 Owner"]
    Admin["🛡️ Admin"]
    Web["🖥️ Web App (Next.js)<br/>owner-site · Vercel"]
    App["📱 แอปมือถือ<br/>ผู้ใช้หอพัก"]
    ESP["🔌 ESP32<br/>เซนเซอร์ + รีเลย์"]

    subgraph FB["🔥 Firebase"]
        direction LR
        Auth["Authentication"]
        FS[("Cloud Firestore")]
        ST[("Storage")]
        Auth ~~~ FS ~~~ ST
    end

    Owner --> Web
    Admin --> Web
    Web <-- "ล็อกอิน · อ่าน · จัดการ" --> FB
    App <--> FB
    ESP <--> FB
```

โครงสร้างข้อมูลแบบลำดับชั้น: **Owner → Dormitory → Washer** (รองรับเจ้าของหลายหอพัก)

## 📊 ความสามารถหลัก

<table>
<tr>
<td width="50%" valign="top">

### Owner

- 🟢 สถานะเครื่องแบบเรียลไทม์ (ว่าง / กำลังใช้ / ปิดปรับปรุง / ขาดการเชื่อมต่อ)
- 💰 กราฟรายได้รายวัน / เดือน / ปี
- 🧾 ประวัติการใช้งานเครื่องในหอของตน
- 💧 ติดตามการใช้สาธารณูปโภค
- 🛠️ รับและอัปเดตสถานะงานแจ้งซ่อม
- 👤 จัดการโปรไฟล์

</td>
<td width="50%" valign="top">

### Admin

- 👥 สร้าง/แก้ไข/ลบบัญชี Owner
- 🏢 จัดการหอพัก
- 🧺 จัดการเครื่องซักผ้า
- 🔑 จัดการบัญชีผู้ดูแลระบบ
- 📈 แดชบอร์ดภาพรวมทั้งระบบ

</td>
</tr>
</table>

🔐 ล็อกอินด้วย Firebase Auth (Email/Password, Google) แยกสิทธิ์ Owner / Admin และเก็บ session รายแท็บ

## 🧰 เทคโนโลยี

| ส่วน | ใช้ |
|---|---|
| Framework | [Next.js](https://nextjs.org) (App Router) · React · TypeScript |
| Styling | Tailwind CSS |
| Backend | Firebase — Auth, Firestore, Storage |
| กราฟ | Recharts |
| Hosting | Vercel |

<details>
<summary><b>📂 โครงสร้างโปรเจกต์</b></summary>

```
src/
├─ app/
│  ├─ login · register · forget-password     หน้าเข้าสู่ระบบ
│  ├─ dashboard · washer-info · report       หน้าของ Owner
│  ├─ history_usage · utility-usage · profile
│  ├─ admin/                                 หน้าของ Admin
│  │  └─ dashboard · owners · dorms · washers · admins
│  └─ api/admin/                             API route ฝั่ง Admin
├─ components/                               navbar, loading, styles
├─ lib/                                      firebase.ts และ utility
├─ services/                                 AuthContext, OwnerDataContext, auth
├─ types/                                    type ของ database
└─ middleware.ts                             redirect หน้า login
```

</details>

## 🚀 เริ่มต้นใช้งาน

**ต้องมี:** Node.js 20+ · npm

**1. ติดตั้ง dependency**

```bash
npm install
```

**2. สร้างไฟล์ `.env.local` ที่รากโปรเจกต์**

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

> [!IMPORTANT]
> `.env.local` ไม่อยู่ใน git — ถ้าไม่มีไฟล์นี้ทุกหน้าจะ error 500 (`auth/invalid-api-key`) · ขอค่าจากเจ้าของโปรเจกต์หรือดูใน Firebase Console

**3. รันเว็บ**

```bash
npm run dev
```

เปิด [http://localhost:3000](http://localhost:3000)

| คำสั่ง | ความหมาย |
|---|---|
| `npm run dev` | รันโหมดพัฒนา |
| `npm run build` | build สำหรับ production |
| `npm start` | รัน production server |
| `npm run lint` | ตรวจโค้ดด้วย ESLint |

## ☁️ Deploy

Push เข้า `main` แล้ว Vercel จะ deploy ให้อัตโนมัติ

1. Import repo ใน [Vercel](https://vercel.com) (Framework: Next.js)
2. ตั้ง Environment Variables ทั้ง 6 ตัวด้านบน
3. เพิ่มโดเมนของ Vercel ใน Firebase Console → **Authentication → Settings → Authorized domains** ไม่เช่นนั้นล็อกอินไม่ได้

## 🔒 ไฟล์ลับ (ห้าม commit)

- `.env.local` / `.env*`
- service account key หรือ private key ใด ๆ
