@echo off
chcp 65001 >nul
title HỆ THỐNG TIẾP NHẬN PHẢN ÁNH SINH VIÊN (PYTHON BACKEND)
cd /d "%~dp0"

echo =========================================================================
echo    ĐANG KHỞI ĐỘNG HỆ THỐNG VỚI BACKEND PYTHON (FASTAPI)
echo =========================================================================
echo  - Cơ sở dữ liệu: Microsoft SQL Server (MSI\VANTHAN) ^& SQLite dự phòng
echo  - Giao diện: React 19 + TypeScript (Đã build sẵn)
echo  - Tích hợp: «system» AI Assistant (Phân loại, Tóm tắt, Lọc spam, Chatbot)
echo.
echo  Đang mở server tại: http://127.0.0.1:8000
echo  (Nhấn Ctrl+C để dừng server)
echo =========================================================================
echo.

uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
pause

