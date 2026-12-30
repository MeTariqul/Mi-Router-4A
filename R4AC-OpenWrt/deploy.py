"""Copy the web interface to a router that already runs OpenWrt, without rebuilding the image.

Usage: python deploy.py [router-ip]
The root password is read from R4AC_PASSWORD, or asked for. Requires: pip install paramiko
LuCI is not needed; the rpcd-mod-luci, rpcd-mod-ucode, cgi-io and uhttpd-mod-ubus packages are.
"""
import getpass
import os
import sys

import paramiko

HERE = os.path.dirname(os.path.abspath(__file__))
ACL = "usr/share/rpcd/acl.d/custom-ui.json"
PLUGIN = "usr/share/rpcd/ucode/r4ac"
EXECUTABLE = "/usr/sbin/r4ac-watchdog /usr/sbin/r4ac-repeater /www/cgi-bin/luci"
REDIRECT = "etc/uci-defaults/99-r4ac-redirect"
CREDITS = "etc/uci-defaults/99-r4ac-credits"


def files():
    web = os.path.join(HERE, "web")
    for folder, _, names in os.walk(web):
        for name in names:
            if name == "mock.js":
                continue
            local = os.path.join(folder, name)
            yield local, "/www/" + os.path.relpath(local, web).replace(os.sep, "/")
    yield os.path.join(HERE, "overlay", *ACL.split("/")), "/" + ACL
    yield os.path.join(HERE, "overlay", *PLUGIN.split("/")), "/" + PLUGIN
    yield os.path.join(HERE, "overlay", "www", "cgi-bin", "luci"), "/www/cgi-bin/luci"
    yield os.path.join(HERE, "overlay", "etc", "config", "r4ac_ui"), "/etc/config/r4ac_ui"
    for script in ("r4ac-watchdog", "r4ac-repeater"):
        yield os.path.join(HERE, "overlay", "usr", "sbin", script), "/usr/sbin/" + script


def run(client, command, data=None):
    stdin, stdout, _ = client.exec_command(command)
    if data is not None:
        stdin.write(data)
    stdin.close()
    code = stdout.channel.recv_exit_status()
    if code:
        raise RuntimeError("%s failed with code %d" % (command, code))


def connect(client, host, password):
    """A router without a password wants SSH "none" sign-in, not an empty password."""
    try:
        client.connect(host, username="root", password=password or None, timeout=10, look_for_keys=False, allow_agent=False)
    except paramiko.AuthenticationException:
        sys.exit("The router refused that password. Run this again and retype it.")
    except paramiko.SSHException:
        transport = client.get_transport()
        if password or transport is None or not transport.is_active():
            raise
        try:
            transport.auth_none("root")
        except paramiko.AuthenticationException:
            sys.exit("This router has a password. Run this again and type it.")


def main():
    host = sys.argv[1] if len(sys.argv) > 1 else "192.168.1.1"
    password = os.environ.get("R4AC_PASSWORD")
    if password is None:
        password = getpass.getpass("Root password for %s (Enter if none): " % host)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    connect(client, host, password)
    try:
        run(client, "mkdir -p /www/js /www/css /www/cgi-bin /usr/share/rpcd/ucode; true")
        for local, remote in files():
            if remote == "/etc/config/r4ac_ui":
                stdin, stdout, _ = client.exec_command("test -f " + remote)
                if stdout.channel.recv_exit_status() == 0:
                    continue  # keep the user's appearance settings
            with open(local, "rb") as f:
                run(client, "cat > " + remote, f.read().replace(b"\r\n", b"\n"))
            print("uploaded", remote)
        run(client, "chmod 755 " + EXECUTABLE + " && /etc/init.d/rpcd restart")
        with open(os.path.join(HERE, "overlay", *REDIRECT.split("/")), "rb") as f:
            run(client, "sh && /etc/init.d/uhttpd restart", f.read().replace(b"\r\n", b"\n"))
        with open(os.path.join(HERE, "overlay", *CREDITS.split("/")), "rb") as f:
            run(client, "sh", f.read().replace(b"\r\n", b"\n"))
    finally:
        client.close()
    print("Done. Open http://%s/" % host)


if __name__ == "__main__":
    main()
