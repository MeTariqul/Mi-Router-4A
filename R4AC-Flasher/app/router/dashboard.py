"""Dashboard stats: CPU, RAM, storage, uptime."""
from app import config


def get_stats(ssh_conn):
    stats = {"cpu": "Unknown", "ram": "Unknown", "storage": "Unknown", "uptime": "Unknown",
             "load": "Unknown"}
    try:
        rc, out, _ = ssh_conn.exec("cat /proc/loadavg")
        if out.strip():
            stats["load"] = out.strip().split()[0:3]
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("grep -c ^processor /proc/cpuinfo")
        stats["cpu_cores"] = out.strip()
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("free | awk '/Mem:/ {print $2, $3, $4}'")
        if out.strip():
            t, u, f = out.strip().split()
            stats["ram"] = {"total": t, "used": u, "free": f}
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("df /overlay 2>/dev/null | tail -1")
        if out.strip():
            parts = out.split()
            if len(parts) >= 5:
                stats["storage"] = {"total": parts[1], "used": parts[2],
                                    "avail": parts[3], "use": parts[4]}
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("uptime")
        if out.strip():
            stats["uptime"] = out.strip()
    except Exception:
        pass
    try:
        rc, out, _ = ssh_conn.exec("cat /proc/cpuinfo | grep -i 'system type\\|machine' | head -2")
        if out.strip():
            stats["cpu"] = out.strip()
    except Exception:
        pass
    return stats
