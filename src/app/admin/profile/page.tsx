"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/services/AuthContext";
import { doc, updateDoc, onSnapshot, collection, getCountFromServer, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { updateProfile } from "firebase/auth";
import { reauthenticateAndChangePassword } from "@/services/auth";
import { compressImageToDataUrl } from "@/lib/imageUtils";
import { AdminData } from "@/types/database";
import LoadingSpinner from "@/components/LoadingSpinner";
import "@/components/styles/profile.css";

interface PasswordFieldProps {
  label: string;
  value: string;
  placeholder: string;
  show: boolean;
  onToggleShow: () => void;
  onChange: (val: string) => void;
}

function PasswordField({
  label,
  value,
  placeholder,
  show,
  onToggleShow,
  onChange,
}: PasswordFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-slate-600">{label}</label>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          className="w-full px-3.5 py-2.5 pr-10 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none transition-colors"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
        >
          <i className={`fa-solid ${show ? "fa-eye-slash" : "fa-eye"} text-sm`} />
        </button>
      </div>
    </div>
  );
}

export default function AdminProfilePage() {
  const router = useRouter();
  const { user, adminData, isAdmin, loading: authLoading } = useAuth();

  const [profile, setProfile] = useState<AdminData | null>(null);
  const [stats, setStats] = useState({ totalOwners: 0, totalDorms: 0, totalWashers: 0, totalAdmins: 0 });
  const [statsLoading, setStatsLoading] = useState(true);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isEditingPassword, setIsEditingPassword] = useState(false);

  // Form State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: "", tel: "", address: "" });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPwd, setShowPwd] = useState({ current: false, next: false, confirm: false });

  // Feedback banner & modal error
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [modalError, setModalError] = useState("");

  // Sync admin profile in real-time
  useEffect(() => {
    if (!adminData?.id) return;

    const adminRef = doc(db, "ADMIN", adminData.id);
    const unsubscribe = onSnapshot(
      adminRef,
      (snapshot) => {
        if (snapshot.exists()) {
          setProfile({ id: snapshot.id, ...snapshot.data() } as AdminData);
        } else {
          setProfile(adminData);
        }
      },
      (err) => {
        console.error("Error listening to admin doc:", err);
        setProfile(adminData);
      }
    );

    return () => unsubscribe();
  }, [adminData]);

  // Load Admin System Stats
  useEffect(() => {
    if (!isAdmin) return;

    let cancelled = false;
    const fetchAdminStats = async () => {
      try {
        setStatsLoading(true);
        const [ownersCount, dormsCount, washersCount, adminsCount] = await Promise.all([
          getCountFromServer(collection(db, "OWNER")),
          getCountFromServer(collection(db, "DORMITORY")),
          getCountFromServer(collection(db, "WASHER")),
          getCountFromServer(collection(db, "ADMIN")),
        ]);
        if (!cancelled) {
          setStats({
            totalOwners: ownersCount.data().count,
            totalDorms: dormsCount.data().count,
            totalWashers: washersCount.data().count,
            totalAdmins: adminsCount.data().count,
          });
        }
      } catch (err) {
        console.error("Error loading admin stats:", err);
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    };

    fetchAdminStats();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // Protect route
  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.replace("/dashboard");
    }
  }, [authLoading, isAdmin, router]);

  const displayName = profile?.Admin_name || adminData?.Admin_name || user?.displayName || "Admin";
  const displayEmail = profile?.Admin_email || adminData?.Admin_email || user?.email || "-";
  const displayTel = profile?.Admin_tel || adminData?.Admin_tel || "";
  const displayAddress = profile?.Admin_address || adminData?.Admin_address || "";

  const openEditModal = () => {
    setModalError("");
    setFeedback(null);
    setSelectedImageFile(null);
    setImageUrlInput("");
    setShowUrlInput(false);
    setImagePreviewUrl(
      profile?.Admin_image_url ||
      profile?.photoURL ||
      adminData?.Admin_image_url ||
      adminData?.photoURL ||
      user?.photoURL ||
      null
    );
    setProfileForm({
      name: displayName === "Admin" ? "" : displayName,
      tel: displayTel,
      address: displayAddress,
    });
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setShowPwd({ current: false, next: false, confirm: false });
    setIsEditingPassword(false);
    setIsEditModalOpen(true);
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setModalError("ขนาดรูปภาพต้องไม่เกิน 10 MB");
      return;
    }

    if (!file.type.startsWith("image/")) {
      setModalError("กรุณาเลือกไฟล์รูปภาพที่ถูกต้อง (PNG, JPG, JPEG, WebP)");
      return;
    }

    setModalError("");
    try {
      // Compress and convert to compact Data URL client-side
      const dataUrl = await compressImageToDataUrl(file, 256, 0.82);
      setSelectedImageFile(file);
      setImagePreviewUrl(dataUrl);
      setImageUrlInput("");
    } catch (compressErr) {
      console.error("Compression error:", compressErr);
      setModalError("ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่อีกครั้ง");
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentAdminId = profile?.id || adminData?.id;
    if (!currentAdminId || !user) return;

    const finalName = profileForm.name.trim();
    if (!finalName) {
      setModalError("กรุณากรอกชื่อ-นามสกุล");
      return;
    }

    const { currentPassword, newPassword, confirmPassword } = passwordForm;
    const wantsPasswordChange =
      isEditingPassword && Boolean(currentPassword || newPassword || confirmPassword);

    if (wantsPasswordChange) {
      if (!currentPassword) {
        setModalError("กรุณากรอกรหัสผ่านเดิมเพื่อยืนยันตัวตน");
        return;
      }
      if (newPassword.length < 6) {
        setModalError("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร");
        return;
      }
      if (newPassword !== confirmPassword) {
        setModalError("รหัสผ่านใหม่และยืนยันรหัสผ่านใหม่ไม่ตรงกัน");
        return;
      }
      if (newPassword === currentPassword) {
        setModalError("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม");
        return;
      }
    }

    setModalError("");
    setIsSaving(true);

    try {
      let newPhotoURL =
        profile?.Admin_image_url ||
        profile?.photoURL ||
        adminData?.Admin_image_url ||
        adminData?.photoURL ||
        user?.photoURL ||
        "";

      // If user provided a custom image URL or compressed image Data URL
      if (imageUrlInput.trim()) {
        newPhotoURL = imageUrlInput.trim();
      } else if (imagePreviewUrl && imagePreviewUrl.startsWith("data:image/")) {
        newPhotoURL = imagePreviewUrl;
      }

      if (newPhotoURL) {
        try {
          if (!newPhotoURL.startsWith("data:") || newPhotoURL.length < 2000) {
            await updateProfile(user, { photoURL: newPhotoURL, displayName: finalName });
          } else {
            await updateProfile(user, { displayName: finalName });
          }
        } catch (authProfileErr) {
          console.warn("Could not sync photoURL to Firebase Auth (stored in Firestore instead):", authProfileErr);
        }
      } else {
        await updateProfile(user, { displayName: finalName });
      }

      if (wantsPasswordChange) {
        try {
          await reauthenticateAndChangePassword(user, currentPassword, newPassword);
        } catch (authErr: unknown) {
          console.error("Auth Password Update Error:", authErr);
          const code =
            authErr && typeof authErr === "object" && "code" in authErr
              ? String((authErr as { code: unknown }).code)
              : "";

          if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
            setModalError("รหัสผ่านเดิมไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง");
          } else if (code === "auth/weak-password") {
            setModalError("รหัสผ่านใหม่คาดเดาง่ายเกินไป ต้องมีอย่างน้อย 6 ตัวอักษร");
          } else if (code === "auth/too-many-requests") {
            setModalError("กรอกรหัสผ่านผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
          } else if (code === "auth/requires-recent-login") {
            setModalError("เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนเปลี่ยนรหัสผ่าน");
          } else {
            setModalError("ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง");
          }
          setIsSaving(false);
          return;
        }
      }

      const docRef = doc(db, "ADMIN", currentAdminId);
      const updateData: Record<string, unknown> = {
        Admin_name: finalName,
        Admin_tel: profileForm.tel.trim(),
        Admin_address: profileForm.address.trim(),
        ...(newPhotoURL ? { Admin_image_url: newPhotoURL } : {}),
        updated_at: serverTimestamp(),
      };

      await updateDoc(docRef, updateData);
      setProfile((prev) => (prev ? ({ ...prev, ...updateData } as AdminData) : null));
      setIsEditModalOpen(false);
      setIsEditingPassword(false);
      setSelectedImageFile(null);
      setImageUrlInput("");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setFeedback({
        type: "success",
        text: wantsPasswordChange
          ? "บันทึกข้อมูลและเปลี่ยนรหัสผ่านเรียบร้อยแล้ว"
          : "บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว",
      });
    } catch (error) {
      console.error("Error updating admin profile:", error);
      setModalError("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    } finally {
      setIsSaving(false);
    }
  };

  // Skeleton Loading identical to owner profile
  if (authLoading || (!profile && !adminData)) {
    return (
      <div className="profile-container">
        <div className="w-full animate-pulse space-y-6">
          <div className="profile-page-header">
            <div className="h-8 w-36 bg-slate-200 rounded" />
          </div>
          <div className="profile-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <div className="h-[72px] w-[72px] rounded-full bg-slate-200 shrink-0" />
              <div className="space-y-2.5">
                <div className="h-7 w-48 bg-slate-200 rounded" />
                <div className="h-4 w-64 bg-slate-100 rounded" />
              </div>
            </div>
            <div className="h-9 w-28 bg-slate-100 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5 max-w-[980px]">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="profile-card p-5 space-y-2">
                <div className="h-4 w-24 bg-slate-200 rounded" />
                <div className="h-6 w-16 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-container">
      <div className="w-full">
        <div className="profile-page-header" />

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`mb-6 px-4 py-3.5 rounded-xl text-sm font-medium flex items-center justify-between gap-3 border ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <i
                className={`fa-solid ${
                  feedback.type === "success" ? "fa-circle-check" : "fa-circle-exclamation"
                }`}
              />
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="ปิดข้อความแจ้งเตือน"
            >
              <i className="fa-solid fa-xmark text-sm" />
            </button>
          </div>
        )}

        {/* Top Minimal Profile Header (Identical theme to Owner Profile) */}
        <header className="profile-card p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Left: Avatar + Name + Contact */}
            <div className="flex items-center gap-5 min-w-0">
              <img
                src={
                  profile?.Admin_image_url ||
                  profile?.photoURL ||
                  adminData?.Admin_image_url ||
                  adminData?.photoURL ||
                  user?.photoURL ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=f1f5f9&color=1e293b&size=160`
                }
                alt="Profile Avatar"
                className="h-[72px] w-[72px] rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-[22px] leading-tight font-bold text-[#0f172a] tracking-tight truncate">
                    {displayName}
                  </h2>
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                    Admin
                  </span>
                </div>
                <p className="text-[14px] text-[#64748b] mt-1 truncate">
                  {displayEmail}
                  {displayTel ? ` · ${displayTel}` : ""}
                </p>
                
              </div>
            </div>

            {/* Right: Edit Profile button + Quick summary stats */}
            <div className="flex sm:flex-col sm:items-end justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={openEditModal}
                className="px-4 py-2 rounded-[10px] border border-slate-200 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
              >
                Edit Profile
              </button>

              <div className="flex items-center gap-5 text-[13px] text-[#64748b]">
                <span>
                  <strong className="text-[#0f172a] font-bold text-[15px]">
                    {statsLoading ? "..." : stats.totalOwners}
                  </strong>{" "}
                  เจ้าของหอพัก
                </span>
                <span>
                  <strong className="text-[#0f172a] font-bold text-[15px]">
                    {statsLoading ? "..." : stats.totalDorms}
                  </strong>{" "}
                  หอพัก
                </span>
                <span>
                  <strong className="text-[#0f172a] font-bold text-[15px]">
                    {statsLoading ? "..." : stats.totalWashers}
                  </strong>{" "}
                  เครื่อง
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Section 1: ข้อมูลบัญชีผู้ดูแลระบบ (Admin Account Details) */}
        <section className="mb-6">
          <div className="w-full profile-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-[18px] font-extrabold text-[#1e293b]">ข้อมูลบัญชีผู้ดูแลระบบ</h2>
              <span className="text-xs text-slate-400">ระดับสิทธิ์: Super Admin</span>
            </div>
            <dl className="space-y-3 text-[14px]">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-1 sm:gap-4">
                <dt className="text-[13px] text-[#64748b]">รหัสผู้ดูแล (Admin ID)</dt>
                <dd className="sm:col-span-3 text-[#1e293b] font-mono text-xs font-medium select-all">
                  {profile?.Admin_ID || profile?.id || adminData?.id || user?.uid || "-"}
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-1 sm:gap-4">
                <dt className="text-[13px] text-[#64748b]">อีเมลเข้าสู่ระบบ</dt>
                <dd className="sm:col-span-3 text-[#1e293b] font-medium">{displayEmail}</dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-1 sm:gap-4">
                <dt className="text-[13px] text-[#64748b]">เบอร์โทรศัพท์</dt>
                <dd className="sm:col-span-3 text-[#1e293b] font-medium">{displayTel || "-"}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Section 2: ภาพรวมทรัพยากรในระบบ (System Overview) */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <h2 className="text-[18px] font-extrabold text-[#1e293b]">
              ทรัพยากรในความดูแลของระบบ
            </h2>
            <Link
              href="/admin/dashboard"
              className="text-[13px] font-semibold text-blue-600 hover:text-blue-700 transition-colors inline-flex items-center gap-1.5"
            >
              ไปยังหน้า Dashboard <i className="fa-solid fa-arrow-right text-[11px]" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5 max-w-[980px]">
            {/* Owners Card */}
            <Link
              href="/admin/dashboard"
              className="group block profile-card p-5 hover:border-blue-300 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-700 group-hover:text-blue-600 transition-colors">
                  เจ้าของหอพัก
                </span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors shadow-2xs">
                  <i className="fa-solid fa-user-tie text-sm" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-[#0f172a]">
                  {statsLoading ? "..." : stats.totalOwners.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400 ml-1.5">บัญชี</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">จัดการบัญชีเจ้าของหอพักทั้งหมด</p>
            </Link>

            {/* Dorms Card */}
            <Link
              href="/admin/dashboard"
              className="group block profile-card p-5 hover:border-indigo-300 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-700 group-hover:text-indigo-600 transition-colors">
                  หอพักทั้งหมด
                </span>
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors shadow-2xs">
                  <i className="fa-solid fa-building text-sm" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-[#0f172a]">
                  {statsLoading ? "..." : stats.totalDorms.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400 ml-1.5">แห่ง</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">หอพักและพิกัดที่บันทึกในระบบ</p>
            </Link>

            {/* Washers Card */}
            <Link
              href="/admin/dashboard"
              className="group block profile-card p-5 hover:border-emerald-300 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-700 group-hover:text-emerald-600 transition-colors">
                  เครื่องซักผ้า
                </span>
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors shadow-2xs">
                  <i className="fa-solid fa-screwdriver-wrench text-sm" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-[#0f172a]">
                  {statsLoading ? "..." : stats.totalWashers.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400 ml-1.5">เครื่อง</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">เครื่องซักผ้าและอุปกรณ์ IoT</p>
            </Link>

            {/* Admins Card */}
            <Link
              href="/admin/admins"
              className="group block profile-card p-5 hover:border-amber-300 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-700 group-hover:text-amber-600 transition-colors">
                  ผู้ดูแลระบบ
                </span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center group-hover:bg-amber-600 group-hover:text-white transition-colors shadow-2xs">
                  <i className="fa-solid fa-user-shield text-sm" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-[#0f172a]">
                  {statsLoading ? "..." : stats.totalAdmins.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400 ml-1.5">ท่าน</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">จัดการบัญชีผู้ดูแลระบบ</p>
            </Link>
          </div>
        </section>
      </div>

      {/* Minimal Edit Profile Modal (Identical Theme to Owner Profile) */}
      {isEditModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !isSaving && setIsEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-semibold text-slate-900">แก้ไขข้อมูลส่วนตัว</h2>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                disabled={isSaving}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto">
              {modalError && (
                <div className="mb-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
                  <i className="fa-solid fa-circle-exclamation" />
                  <span>{modalError}</span>
                </div>
              )}

              <form onSubmit={handleSaveModal} className="space-y-4">
                {/* Profile Picture */}
                <div className="flex flex-col items-center justify-center pt-1 pb-2">
                  <div
                    className="relative group cursor-pointer"
                    onClick={() => fileInputRef.current?.click()}
                    title="คลิกเพื่อเลือกรูปโปรไฟล์ใหม่"
                  >
                    <img
                      src={
                        imagePreviewUrl ||
                        profile?.Admin_image_url ||
                        profile?.photoURL ||
                        adminData?.Admin_image_url ||
                        adminData?.photoURL ||
                        user?.photoURL ||
                        `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || "Admin")}&background=f1f5f9&color=1e293b&size=160`
                      }
                      alt="Profile Avatar Preview"
                      className="w-24 h-24 rounded-full object-cover border-2 border-slate-200 shadow-sm bg-slate-100 group-hover:opacity-90 transition-opacity"
                    />
                    <div className="absolute inset-0 rounded-full bg-black/35 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                      <i className="fa-solid fa-camera text-base" />
                      <span className="text-[11px] font-medium mt-1">เปลี่ยนรูป</span>
                    </div>
                    <button
                      type="button"
                      className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center border-2 border-white shadow hover:bg-slate-800 transition-colors cursor-pointer"
                      title="เลือกรูปภาพใหม่"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      <i className="fa-solid fa-camera text-[11px]" />
                    </button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageSelect}
                  />
                  <div className="flex items-center gap-3 mt-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs text-blue-600 hover:text-blue-700 font-medium cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-cloud-arrow-up mr-1" />
                      เลือกรูปภาพจากเครื่อง
                    </button>
                    <span className="text-slate-300 text-xs">|</span>
                    <button
                      type="button"
                      onClick={() => setShowUrlInput(!showUrlInput)}
                      className="text-xs text-slate-500 hover:text-slate-700 font-medium cursor-pointer transition-colors"
                    >
                      <i className="fa-solid fa-link mr-1" />
                      {showUrlInput ? "ซ่อนช่องใส่ลิงก์" : "วางลิงก์รูปภาพ"}
                    </button>
                  </div>

                  {showUrlInput && (
                    <div className="w-full mt-2.5">
                      <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setImageUrlInput(val);
                          if (val.trim()) {
                            setImagePreviewUrl(val.trim());
                            setSelectedImageFile(null);
                          }
                        }}
                        placeholder="วางลิงก์รูปภาพ (เช่น https://example.com/photo.jpg)"
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
                      />
                    </div>
                  )}
                </div>

                {/* Name */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-slate-600">ชื่อ-นามสกุล</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none transition-colors"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    placeholder="กรอกชื่อ-นามสกุล"
                  />
                </div>

                {/* Password Row */}
                {!isEditingPassword ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-slate-600">รหัสผ่าน</label>
                    <div className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 flex items-center justify-between gap-3">
                      <span className="font-mono text-slate-600 tracking-wider select-none">••••••••••••</span>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError("");
                          setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
                          setShowPwd({ current: false, next: false, confirm: false });
                          setIsEditingPassword(true);
                        }}
                        className="px-3 py-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer shrink-0"
                      >
                        แก้ไข
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 bg-slate-50/70 border border-slate-200 rounded-lg p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-800">เปลี่ยนรหัสผ่าน</span>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError("");
                          setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
                          setIsEditingPassword(false);
                        }}
                        className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                    </div>

                    <PasswordField
                      label="รหัสผ่านเดิม"
                      value={passwordForm.currentPassword}
                      placeholder="กรอกรหัสผ่านปัจจุบัน"
                      show={showPwd.current}
                      onToggleShow={() => setShowPwd((p) => ({ ...p, current: !p.current }))}
                      onChange={(val) => {
                        setModalError("");
                        setPasswordForm((f) => ({ ...f, currentPassword: val }));
                      }}
                    />
                    <PasswordField
                      label="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"
                      value={passwordForm.newPassword}
                      placeholder="กรอกรหัสผ่านใหม่"
                      show={showPwd.next}
                      onToggleShow={() => setShowPwd((p) => ({ ...p, next: !p.next }))}
                      onChange={(val) => {
                        setModalError("");
                        setPasswordForm((f) => ({ ...f, newPassword: val }));
                      }}
                    />
                    <PasswordField
                      label="ยืนยันรหัสผ่านใหม่"
                      value={passwordForm.confirmPassword}
                      placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                      show={showPwd.confirm}
                      onToggleShow={() => setShowPwd((p) => ({ ...p, confirm: !p.confirm }))}
                      onChange={(val) => {
                        setModalError("");
                        setPasswordForm((f) => ({ ...f, confirmPassword: val }));
                      }}
                    />
                  </div>
                )}

                {/* Telephone */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-slate-600">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none transition-colors"
                    value={profileForm.tel}
                    onChange={(e) => setProfileForm({ ...profileForm, tel: e.target.value })}
                    placeholder="08X-XXX-XXXX"
                  />
                </div>

                {/* Address / Department */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-slate-600">ที่อยู่ / ฝ่ายงาน / ข้อมูลเพิ่มเติม</label>
                  <textarea
                    rows={3}
                    className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none transition-colors resize-none"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    placeholder="ระบุที่อยู่ ฝ่ายงาน หรือข้อมูลติดต่อเพิ่มเติม"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                  >
                    {isSaving ? <LoadingSpinner size="sm" light label="กำลังบันทึก..." /> : "บันทึกข้อมูล"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
