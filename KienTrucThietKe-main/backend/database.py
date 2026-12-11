import os
import pyodbc
import sqlite3
import hashlib
from datetime import datetime, timezone

# Cấu hình SQL Server
SQL_SERVER = r"MSI\VANTHAN"
SQL_DATABASE = "StudentFeedback"
SQL_USER = "sa"
SQL_PASSWORD = "12"

DB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "database")
SQLITE_PATH = os.path.join(DB_DIR, "app.db")

def hash_pw(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()

def get_connection():
    """
    Ưu tiên kết nối SQL Server của bạn.
    Nếu có lỗi kết nối, tự động chuyển sang SQLite dự phòng.
    """
    # 1. Thử kết nối SQL Server
    try:
        conn_str = (
            f"DRIVER={{ODBC Driver 17 for SQL Server}};"
            f"SERVER={SQL_SERVER};"
            f"DATABASE={SQL_DATABASE};"
            f"UID={SQL_USER};"
            f"PWD={SQL_PASSWORD};"
            f"TrustServerCertificate=yes;"
        )
        conn = pyodbc.connect(conn_str, timeout=3)
        return conn, "mssql"
    except Exception:
        pass

    try:
        conn_str = (
            f"DRIVER={{SQL Server}};"
            f"SERVER={SQL_SERVER};"
            f"DATABASE={SQL_DATABASE};"
            f"UID={SQL_USER};"
            f"PWD={SQL_PASSWORD};"
        )
        conn = pyodbc.connect(conn_str, timeout=3)
        return conn, "mssql"
    except Exception:
        pass

    # 2. Fallback sang SQLite
    os.makedirs(DB_DIR, exist_ok=True)
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn, "sqlite"

def row_to_dict(cursor, row):
    if row is None:
        return None
    columns = [col[0] for col in cursor.description]
    return dict(zip(columns, row))

def rows_to_dict(cursor, rows):
    if not rows:
        return []
    columns = [col[0] for col in cursor.description]
    return [dict(zip(columns, row)) for row in rows]
