'use client';

import AdminLayout from '@/components/navbar_layout'; // เช็ก path ของคุณให้ถูกต้อง
import '@/components/styles/dashboard.css';

export default function DashboardPage() {
  return (
    <div>
      <div className="isr-container ">
        <div className="top-box">
          <h1>รายได้วันนี้</h1>
          <p>฿ 1,000</p>
        </div>
        <div className="top-box">
          <h1>สถานะเครื่องรวม</h1>
          <p>พร้อมใช้งาน 5 เครื่อง</p>
        </div>
        <div className="top-box">
          <h1>Report คงเหลือ</h1>
          <p>10 รายการ</p>
        </div>
      </div>


      <div style={{display:'flex'}}>
        <div className="chart-container">
          <div className="list-container">
            <button>รายวัน</button>
            <button>รายสัปดาห์</button>
            <button>รายเดือน</button>
          </div>

          <div className="chart-card">
            <div className="chart-title">รายได้สัปดาห์นี้ (บาท)</div>
            
            <div className="chart-area">
              <div className="bar-wrapper">
                <div className="bar" style={{height: '40%'}} data-value="400฿"></div>
                <span className="label">จ.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '60%'}} data-value="600฿"></div>
                <span className="label">อ.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '30%'}} data-value="300฿"></div>
                <span className="label">พ.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '80%'}} data-value="800฿"></div>
                <span className="label">พฤ.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '50%'}} data-value="500฿"></div>
                <span className="label">ศ.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '90%'}} data-value="900฿"></div>
                <span className="label">ส.</span>
              </div>
              
              <div className="bar-wrapper">
                <div className="bar" style={{height: '100%'}} data-value="1,000฿"></div>
                <span className="label">อา.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="washer-list-container">
          <h2 className="head-all-washer">รายการเครื่องซักผ้า</h2>
        </div>
      </div>
    </div>
  );
}