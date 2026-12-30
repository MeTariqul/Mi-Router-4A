"""Network tools: ping, traceroute, DNS, DHCP leases."""
from app import config


def run_ping(ssh_conn, host, count=4):
    rc, out, err = ssh_conn.exec("ping -c %d %s 2>&1" % (count, host), timeout=30)
    return rc, out + err


def run_traceroute(ssh_conn, host):
    rc, out, err = ssh_conn.exec("traceroute %s 2>&1 || tracert %s 2>&1" % (host, host), timeout=60)
    return rc, out + err


def run_dns(ssh_conn, host):
    rc, out, err = ssh_conn.exec("nslookup %s 2>&1" % host, timeout=20)
    if "not found" in (out + err).lower():
        rc, out2, err2 = ssh_conn.exec("dig %s 2>&1" % host, timeout=20)
        out = out + "\n" + out2
    return rc, out + err


def dhcp_leases(ssh_conn):
    rc, out, err = ssh_conn.exec("cat /tmp/dhcp.leases 2>/dev/null")
    leases = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 4:
            leases.append({
                "expiry": parts[0],
                "mac": parts[1],
                "ip": parts[2],
                "hostname": parts[3],
            })
    return leases
