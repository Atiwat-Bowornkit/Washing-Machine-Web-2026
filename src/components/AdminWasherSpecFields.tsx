'use client';

import React, { useMemo } from 'react';
import { collection, doc, serverTimestamp, WriteBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { WasherBrandData, WasherData, WasherTypeData } from '@/types/database';

export const OTHER_OPTION = '__OTHER__';

export interface WasherSpecFormState {
  typeName: string;
  customTypeName: string;
  capacityKg: string;
  customCapacityKg: string;
  price: string;
  customPrice: string;
  duration: string;
  brandId: string;
  customBrandName: string;
  customBrandWarranty: string;
  customBrandContact: string;
}

export function createInitialWasherSpecState(
  washerTypes: Map<string, WasherTypeData>,
  washerBrands: Map<string, WasherBrandData>,
  existingWasher?: WasherData | null
): WasherSpecFormState {
  const typesList = Array.from(washerTypes.values());
  const brandsList = Array.from(washerBrands.values());

  if (existingWasher) {
    const existingTypeId = existingWasher.Washer_Type_ID || existingWasher.Washer_type_ID || '';
    const matchedType = existingTypeId ? washerTypes.get(existingTypeId) : undefined;

    const typeName = matchedType?.Type_name || existingWasher.Washer_type || '';
    const capacityVal = matchedType?.Capacity_kg !== undefined ? String(matchedType.Capacity_kg) : '';
    const priceVal =
      existingWasher.Washer_price !== undefined
        ? String(existingWasher.Washer_price)
        : matchedType?.Default_price !== undefined
          ? String(matchedType.Default_price)
          : '';

    const uniqueTypeNames = new Set(typesList.map((t) => t.Type_name));
    const typesForName = typesList.filter((t) => t.Type_name === typeName);
    const uniqueCaps = new Set(typesForName.map((t) => String(t.Capacity_kg)));
    const typesForCap = typesForName.filter((t) => String(t.Capacity_kg) === capacityVal);
    const uniquePrices = new Set(
      (typesForCap.length > 0 ? typesForCap : typesForName).map((t) => String(t.Default_price))
    );

    const hasTypeInList = Boolean(typeName && uniqueTypeNames.has(typeName));
    const hasCapInList = Boolean(capacityVal && uniqueCaps.has(capacityVal));
    const hasPriceInList = Boolean(priceVal && uniquePrices.has(priceVal));

    const existingBrandId = existingWasher.Washer_Brand_ID || '';
    const hasBrandInList = Boolean(existingBrandId && washerBrands.has(existingBrandId));

    return {
      typeName: hasTypeInList ? typeName : typeName ? OTHER_OPTION : '',
      customTypeName: hasTypeInList ? '' : typeName,
      capacityKg: hasCapInList ? capacityVal : capacityVal ? OTHER_OPTION : '',
      customCapacityKg: hasCapInList ? '' : capacityVal,
      price: hasPriceInList ? priceVal : priceVal ? OTHER_OPTION : '',
      customPrice: hasPriceInList ? '' : priceVal,
      duration:
        existingWasher.Washer_duration !== undefined && existingWasher.Washer_duration !== null
          ? String(existingWasher.Washer_duration)
          : '45',
      brandId: hasBrandInList ? existingBrandId : '',
      customBrandName: '',
      customBrandWarranty: '',
      customBrandContact: '',
    };
  }

  const firstType = typesList[0];
  const firstBrand = brandsList[0];

  return {
    typeName: firstType ? firstType.Type_name : OTHER_OPTION,
    customTypeName: '',
    capacityKg: firstType ? String(firstType.Capacity_kg) : OTHER_OPTION,
    customCapacityKg: '',
    price: firstType ? String(firstType.Default_price) : OTHER_OPTION,
    customPrice: '',
    duration: '45',
    brandId: firstBrand ? firstBrand.id : '',
    customBrandName: '',
    customBrandWarranty: '',
    customBrandContact: '',
  };
}

export interface ResolvedWasherSpecResult {
  washerTypeId: string;
  washerBrandId: string | null;
  washerPrice: number;
  washerDuration: number;
  createdType?: WasherTypeData;
  createdBrand?: WasherBrandData;
}

/**
 * ตรวจสอบความถูกต้องของข้อมูล spec และเพิ่มคำสั่งสร้าง WASHER_TYPE / WASHER_BRAND ใหม่ลงใน WriteBatch
 * (จะถูกบันทึกพร้อมเครื่องซักผ้าเมื่อเรียก batch.commit())
 */
export function resolveAndQueueWasherSpecs(
  spec: WasherSpecFormState,
  washerTypes: Map<string, WasherTypeData>,
  washerBrands: Map<string, WasherBrandData>,
  batch: WriteBatch
): { ok: true; data: ResolvedWasherSpecResult } | { ok: false; error: string } {
  const finalTypeName = (spec.typeName === OTHER_OPTION ? spec.customTypeName : spec.typeName).trim();
  if (!finalTypeName) {
    return { ok: false, error: 'กรุณาเลือกหรือกรอกประเภทเครื่องซักผ้า' };
  }

  const rawCapacity = spec.capacityKg === OTHER_OPTION ? spec.customCapacityKg : spec.capacityKg;
  const finalCapacityKg = Number(rawCapacity);
  if (!rawCapacity || Number.isNaN(finalCapacityKg) || finalCapacityKg <= 0) {
    return { ok: false, error: 'กรุณาเลือกหรือกรอกน้ำหนักของเครื่องซักผ้าให้ถูกต้อง (มากกว่า 0 กก.)' };
  }

  const rawPrice = spec.price === OTHER_OPTION ? spec.customPrice : spec.price;
  const finalPrice = Number(rawPrice);
  if (!rawPrice || Number.isNaN(finalPrice) || finalPrice <= 0) {
    return { ok: false, error: 'กรุณาเลือกหรือกรอกราคาซักให้ถูกต้อง (มากกว่า 0 บาท)' };
  }

  const finalDuration = Number(spec.duration);
  if (!spec.duration || Number.isNaN(finalDuration) || finalDuration <= 0) {
    return { ok: false, error: 'กรุณากรอกเวลาที่ใช้ในการซัก 1 ครั้งให้ถูกต้อง (มากกว่า 0 นาที)' };
  }

  // 1. ตรวจสอบว่ามีเซ็ต (Type_name, Capacity_kg, Default_price) ตรงกันใน WASHER_TYPE แล้วหรือไม่ (ไม่สนตัวพิมพ์เล็ก-ใหญ่)
  const normalizedTypeName = finalTypeName.toLowerCase();
  const matchedExistingType = Array.from(washerTypes.values()).find(
    (t) =>
      String(t.Type_name || '').trim().toLowerCase() === normalizedTypeName &&
      Number(t.Capacity_kg) === finalCapacityKg &&
      Number(t.Default_price) === finalPrice
  );

  let washerTypeId: string;
  let createdType: WasherTypeData | undefined;

  if (matchedExistingType) {
    washerTypeId = matchedExistingType.id;
  } else {
    const newTypeRef = doc(collection(db, 'WASHER_TYPE'));
    washerTypeId = newTypeRef.id;
    batch.set(newTypeRef, {
      Washer_Type_ID: newTypeRef.id,
      Type_name: finalTypeName,
      Capacity_kg: finalCapacityKg,
      Default_price: finalPrice,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    createdType = {
      id: newTypeRef.id,
      Washer_Type_ID: newTypeRef.id,
      Type_name: finalTypeName,
      Capacity_kg: finalCapacityKg,
      Default_price: finalPrice,
    };
  }

  // 2. ตรวจสอบแบรนด์ใน WASHER_BRAND
  let washerBrandId: string | null = null;
  let createdBrand: WasherBrandData | undefined;

  if (spec.brandId === OTHER_OPTION) {
    const customBrandName = spec.customBrandName.trim();
    if (!customBrandName) {
      return { ok: false, error: 'กรุณากรอกชื่อแบรนด์เครื่องซักผ้าใหม่' };
    }

    const normalizedBrand = customBrandName.toLowerCase();
    const matchedExistingBrand = Array.from(washerBrands.values()).find(
      (b) => String(b.Brand_name || '').trim().toLowerCase() === normalizedBrand
    );

    if (matchedExistingBrand) {
      washerBrandId = matchedExistingBrand.id;
    } else {
      const newBrandRef = doc(collection(db, 'WASHER_BRAND'));
      washerBrandId = newBrandRef.id;

      const warrantyRaw = spec.customBrandWarranty.trim();
      const warrantyMonths =
        warrantyRaw !== '' && !Number.isNaN(Number(warrantyRaw)) && Number(warrantyRaw) >= 0
          ? Number(warrantyRaw)
          : undefined;
      const serviceContact = spec.customBrandContact.trim() || undefined;

      const brandPayload: Record<string, unknown> = {
        Washer_Brand_ID: newBrandRef.id,
        Brand_name: customBrandName,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };
      if (warrantyMonths !== undefined) brandPayload.Warranty_months = warrantyMonths;
      if (serviceContact !== undefined) brandPayload.Service_contact = serviceContact;

      batch.set(newBrandRef, brandPayload);
      createdBrand = {
        id: newBrandRef.id,
        Washer_Brand_ID: newBrandRef.id,
        Brand_name: customBrandName,
        ...(warrantyMonths !== undefined ? { Warranty_months: warrantyMonths } : {}),
        ...(serviceContact !== undefined ? { Service_contact: serviceContact } : {}),
      };
    }
  } else if (spec.brandId) {
    washerBrandId = spec.brandId;
  }

  return {
    ok: true,
    data: {
      washerTypeId,
      washerBrandId,
      washerPrice: finalPrice,
      washerDuration: finalDuration,
      createdType,
      createdBrand,
    },
  };
}

interface AdminWasherSpecFieldsProps {
  spec: WasherSpecFormState;
  onChange: (next: WasherSpecFormState) => void;
  washerTypes: Map<string, WasherTypeData>;
  washerBrands: Map<string, WasherBrandData>;
}

export default function AdminWasherSpecFields({
  spec,
  onChange,
  washerTypes,
  washerBrands,
}: AdminWasherSpecFieldsProps) {
  const typesList = useMemo(() => Array.from(washerTypes.values()), [washerTypes]);
  const brandsList = useMemo(
    () =>
      Array.from(washerBrands.values()).sort((a, b) =>
        String(a.Brand_name || '').localeCompare(String(b.Brand_name || ''), 'th')
      ),
    [washerBrands]
  );

  // รายชื่อประเภทเครื่องซักผ้าที่ไม่ซ้ำจาก WASHER_TYPE
  const typeNameOptions = useMemo(() => {
    const unique = Array.from(new Set(typesList.map((t) => t.Type_name).filter(Boolean)));
    return unique.sort((a, b) => a.localeCompare(b, 'th'));
  }, [typesList]);

  // เซ็ต WASHER_TYPE ที่ตรงกับประเภทที่เลือก (หากเลือกประเภทที่มีอยู่ในฐานข้อมูล)
  const typesForSelectedName = useMemo(() => {
    if (!spec.typeName || spec.typeName === OTHER_OPTION) return typesList;
    return typesList.filter((t) => t.Type_name === spec.typeName);
  }, [typesList, spec.typeName]);

  // รายการน้ำหนัก (กก.) ตามประเภทที่เลือก
  const capacityOptions = useMemo(() => {
    const source = typesForSelectedName.length > 0 ? typesForSelectedName : typesList;
    return Array.from(
      new Set(source.map((t) => t.Capacity_kg).filter((v) => typeof v === 'number' && !Number.isNaN(v)))
    ).sort((a, b) => a - b);
  }, [typesForSelectedName, typesList]);

  // รายการราคาซัก (บาท) ตามประเภทและน้ำหนักที่เลือก
  const priceOptions = useMemo(() => {
    const byCap =
      spec.capacityKg && spec.capacityKg !== OTHER_OPTION
        ? typesForSelectedName.filter((t) => String(t.Capacity_kg) === spec.capacityKg)
        : typesForSelectedName;
    const source = byCap.length > 0 ? byCap : typesForSelectedName.length > 0 ? typesForSelectedName : typesList;
    return Array.from(
      new Set(source.map((t) => t.Default_price).filter((v) => typeof v === 'number' && !Number.isNaN(v)))
    ).sort((a, b) => a - b);
  }, [typesForSelectedName, typesList, spec.capacityKg]);

  const handleTypeNameChange = (nextTypeName: string) => {
    if (nextTypeName === OTHER_OPTION) {
      onChange({
        ...spec,
        typeName: OTHER_OPTION,
        customTypeName: '',
      });
      return;
    }

    const matching = typesList.filter((t) => t.Type_name === nextTypeName);
    const firstMatch = matching[0];
    onChange({
      ...spec,
      typeName: nextTypeName,
      customTypeName: '',
      capacityKg: firstMatch ? String(firstMatch.Capacity_kg) : spec.capacityKg,
      customCapacityKg: firstMatch ? '' : spec.customCapacityKg,
      price: firstMatch ? String(firstMatch.Default_price) : spec.price,
      customPrice: firstMatch ? '' : spec.customPrice,
    });
  };

  const handleCapacityChange = (nextCapacity: string) => {
    if (nextCapacity === OTHER_OPTION) {
      onChange({
        ...spec,
        capacityKg: OTHER_OPTION,
        customCapacityKg: '',
      });
      return;
    }

    const matching = typesForSelectedName.find((t) => String(t.Capacity_kg) === nextCapacity);
    onChange({
      ...spec,
      capacityKg: nextCapacity,
      customCapacityKg: '',
      price: matching ? String(matching.Default_price) : spec.price,
      customPrice: matching ? '' : spec.customPrice,
    });
  };

  const isCreatingNewTypeSet =
    spec.typeName === OTHER_OPTION ||
    spec.capacityKg === OTHER_OPTION ||
    spec.price === OTHER_OPTION;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* แถวที่ 1: ประเภทเครื่องซักผ้า + น้ำหนักของเครื่องซักผ้า */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="form-label">
            ประเภทเครื่องซักผ้า <span className="text-red-500">*</span>
          </label>
          <select
            required
            className="form-input"
            value={spec.typeName}
            onChange={(e) => handleTypeNameChange(e.target.value)}
          >
            <option value="">-- เลือกประเภทเครื่องซักผ้า --</option>
            {typeNameOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value={OTHER_OPTION}>+ ตัวเลือกเพิ่มเติม</option>
          </select>
          {spec.typeName === OTHER_OPTION && (
            <input
              type="text"
              required
              className="form-input"
              style={{ marginTop: '8px' }}
              placeholder="กรอกประเภทใหม่ เช่น ฝาหน้า, ฝาบน"
              value={spec.customTypeName}
              onChange={(e) => onChange({ ...spec, customTypeName: e.target.value })}
            />
          )}
        </div>

        <div>
          <label className="form-label">
            น้ำหนักของเครื่องซักผ้า (กก.) <span className="text-red-500">*</span>
          </label>
          <select
            required
            className="form-input"
            value={spec.capacityKg}
            onChange={(e) => handleCapacityChange(e.target.value)}
          >
            <option value="">-- เลือกน้ำหนัก --</option>
            {capacityOptions.map((cap) => (
              <option key={cap} value={String(cap)}>
                {cap} กก.
              </option>
            ))}
            <option value={OTHER_OPTION}>+ ตัวเลือกเพิ่มเติม</option>
          </select>
          {spec.capacityKg === OTHER_OPTION && (
            <input
              type="number"
              step="any"
              min="0.1"
              required
              className="form-input"
              style={{ marginTop: '8px' }}
              placeholder="กรอกน้ำหนัก เช่น 10, 14"
              value={spec.customCapacityKg}
              onChange={(e) => onChange({ ...spec, customCapacityKg: e.target.value })}
            />
          )}
        </div>
      </div>

      {/* แถวที่ 2: ราคาซัก (บาท) + เวลาที่ใช้ในการซัก 1 ครั้ง (นาที) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="form-label">
            ราคาซัก (บาท) <span className="text-red-500">*</span>
          </label>
          <select
            required
            className="form-input"
            value={spec.price}
            onChange={(e) =>
              onChange({
                ...spec,
                price: e.target.value,
                customPrice: e.target.value === OTHER_OPTION ? spec.customPrice : '',
              })
            }
          >
            <option value="">-- เลือกราคาซัก --</option>
            {priceOptions.map((p) => (
              <option key={p} value={String(p)}>
                ฿ {p} บาท
              </option>
            ))}
            <option value={OTHER_OPTION}>+ ตัวเลือกเพิ่มเติม</option>
          </select>
          {spec.price === OTHER_OPTION && (
            <input
              type="number"
              min="1"
              required
              className="form-input"
              style={{ marginTop: '8px' }}
              placeholder="กรอกราคาซัก เช่น 30, 40, 50"
              value={spec.customPrice}
              onChange={(e) => onChange({ ...spec, customPrice: e.target.value })}
            />
          )}
        </div>

        <div>
          <label className="form-label">
            เวลาที่ใช้ในการซัก 1 ครั้ง (นาที) <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            step="any"
            min="0.01"
            required
            className="form-input"
            placeholder="เช่น 45"
            value={spec.duration}
            onChange={(e) => onChange({ ...spec, duration: e.target.value })}
          />
        </div>
      </div>

      {isCreatingNewTypeSet && (
        <div
          style={{
            fontSize: '12px',
            color: '#1d4ed8',
            backgroundColor: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '10px',
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <i className="fa-solid fa-circle-info"></i>
          <span>
            ระบบจะสร้างเซ็ตข้อมูลใหม่ลงใน <strong>WASHER_TYPE</strong> อัตโนมัติเมื่อกดบันทึกเครื่องซักผ้า
          </span>
        </div>
      )}

      {/* แถวที่ 3: แบรนด์เครื่องซักผ้า */}
      <div>
        <label className="form-label">แบรนด์เครื่องซักผ้า</label>
        <select
          className="form-input"
          value={spec.brandId}
          onChange={(e) =>
            onChange({
              ...spec,
              brandId: e.target.value,
              customBrandName: e.target.value === OTHER_OPTION ? spec.customBrandName : '',
              customBrandWarranty: e.target.value === OTHER_OPTION ? spec.customBrandWarranty : '',
              customBrandContact: e.target.value === OTHER_OPTION ? spec.customBrandContact : '',
            })
          }
        >
          <option value="">-- เลือกแบรนด์เครื่องซักผ้า --</option>
          {brandsList.map((b) => (
            <option key={b.id} value={b.id}>
              {b.Brand_name}
            </option>
          ))}
          <option value={OTHER_OPTION}>+ ตัวเลือกเพิ่มเติม</option>
        </select>

        {spec.brandId === OTHER_OPTION && (
          <div
            style={{
              marginTop: '10px',
              padding: '12px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div>
              <label className="form-label" style={{ fontSize: '12.5px' }}>
                ชื่อแบรนด์ใหม่ <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                className="form-input"
                placeholder="เช่น Samsung, LG, Electrolux"
                value={spec.customBrandName}
                onChange={(e) => onChange({ ...spec, customBrandName: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label" style={{ fontSize: '12.5px' }}>
                  ระยะประกัน (เดือน) <span style={{ color: '#94a3b8', fontWeight: 500 }}>(ไม่บังคับ)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  placeholder="เช่น 12"
                  value={spec.customBrandWarranty}
                  onChange={(e) => onChange({ ...spec, customBrandWarranty: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: '12.5px' }}>
                  เบอร์ติดต่อศูนย์บริการ <span style={{ color: '#94a3b8', fontWeight: 500 }}>(ไม่บังคับ)</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="เช่น 1282 หรือ 02-XXX-XXXX"
                  value={spec.customBrandContact}
                  onChange={(e) => onChange({ ...spec, customBrandContact: e.target.value })}
                />
              </div>
            </div>

            <span style={{ fontSize: '11.5px', color: '#475569' }}>
              <i className="fa-solid fa-circle-info" style={{ color: '#2563eb', marginRight: '6px' }}></i>
              ระบบจะสร้างแบรนด์ใหม่ลงใน <strong>WASHER_BRAND</strong> อัตโนมัติเมื่อกดบันทึกเครื่องซักผ้า
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
