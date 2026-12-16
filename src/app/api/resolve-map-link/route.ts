import { NextResponse } from 'next/server';
import { parseGoogleMapsInput } from '@/lib/dormitoryUtils';

const ALLOWED_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'www.google.com',
  'google.com',
  'maps.google.com',
  'www.google.co.th',
  'google.co.th',
  'maps.google.co.th',
]);

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json({ error: 'กรุณาระบุลิงก์ Google Maps' }, { status: 400 });
    }

    // ถ้าเป็นลิงก์เต็มหรือพิกัดที่ดึงได้ทันทีอยู่แล้ว ให้คืนค่าเลย
    const directParsed = parseGoogleMapsInput(rawUrl);
    if (directParsed && directParsed !== 'short_link') {
      return NextResponse.json({ ...directParsed, resolvedUrl: rawUrl });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    } catch {
      return NextResponse.json({ error: 'รูปแบบลิงก์ไม่ถูกต้อง' }, { status: 400 });
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return NextResponse.json({ error: 'รองรับเฉพาะลิงก์ http/https เท่านั้น' }, { status: 400 });
    }

    if (!ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return NextResponse.json(
        { error: 'อนุญาตเฉพาะลิงก์จาก Google Maps เท่านั้น' },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    try {
      const response = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'Accept-Language': 'th,en;q=0.9',
        },
      });

      const finalUrl = response.url || parsedUrl.toString();
      const fromFinalUrl = parseGoogleMapsInput(finalUrl);
      if (fromFinalUrl && fromFinalUrl !== 'short_link') {
        return NextResponse.json({ ...fromFinalUrl, resolvedUrl: finalUrl });
      }

      // Fallback: ตรวจสอบพิกัดในเนื้อหา HTML ที่ Google Maps ส่งกลับมา (เช่น meta/canonical URL)
      const html = await response.text();
      const fromHtml = parseGoogleMapsInput(html);
      if (fromHtml && fromHtml !== 'short_link') {
        return NextResponse.json({ ...fromHtml, resolvedUrl: finalUrl });
      }

      return NextResponse.json(
        { error: 'ไม่พบพิกัดในลิงก์นี้ กรุณาคลิกขวาที่หมุดบน Google Maps แล้วคัดลอกพิกัดโดยตรง' },
        { status: 422 }
      );
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err) {
    console.error('Error resolving Google Maps link:', err);
    return NextResponse.json(
      { error: 'ไม่สามารถเชื่อมต่อเพื่อแกะลิงก์ได้ กรุณาลองใหม่อีกครั้ง' },
      { status: 500 }
    );
  }
}
