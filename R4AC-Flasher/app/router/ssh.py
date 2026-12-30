"""SSH connection management for the router."""
import socket
import time

import paramiko

from app import config, logger


class SSHError(Exception):
    pass


class RouterSSH:
    def __init__(self):
        self.client = None
        self.host = None
        self.connected = False

    def connect(self, host, user="root", password="", key_file=None, port=22, timeout=15):
        self.disconnect()
        self.host = host
        try:
            c = paramiko.SSHClient()
            c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            kwargs = dict(hostname=host, port=port, username=user, timeout=timeout,
                          banner_timeout=timeout, auth_timeout=timeout)
            if key_file:
                kwargs["key_filename"] = key_file
            else:
                kwargs["password"] = password
            c.connect(**kwargs)
            self.client = c
            self.connected = True
            logger.logger.info("SSH connected to %s", host)
            return True
        except Exception as e:
            self.client = None
            self.connected = False
            logger.logger.error("SSH connect failed %s: %s", host, e)
            raise SSHError(str(e))

    def disconnect(self):
        try:
            if self.client:
                self.client.close()
        except Exception:
            pass
        self.client = None
        self.connected = False

    def exec(self, cmd, timeout=60):
        if not self.client:
            raise SSHError("Not connected")
        logger.log_command(cmd)
        try:
            stdin, stdout, stderr = self.client.exec_command(cmd, timeout=timeout)
            out = stdout.read().decode("utf-8", "replace")
            err = stderr.read().decode("utf-8", "replace")
            rc = stdout.channel.recv_exit_status()
            return rc, out, err
        except socket.timeout:
            raise SSHError("Command timed out: %s" % cmd)
        except Exception as e:
            raise SSHError(str(e))

    def exec_rebooting(self, cmd, timeout=300):
        """For commands that reboot the router: losing the connection returns rc -1."""
        if not self.client:
            raise SSHError("Not connected")
        _stdin, stdout, stderr = self.client.exec_command(cmd, timeout=timeout)
        try:
            out = stdout.read().decode("utf-8", "replace")
            err = stderr.read().decode("utf-8", "replace")
            return stdout.channel.recv_exit_status(), out, err
        except Exception:
            return -1, "", ""

    def exec_to_file(self, cmd, local_path, timeout=300):
        """Stream a command's binary output into a local file."""
        if not self.client:
            raise SSHError("Not connected")
        logger.log_command(cmd)
        try:
            _stdin, stdout, _stderr = self.client.exec_command(cmd, timeout=timeout)
            with open(local_path, "wb") as f:
                for data in iter(lambda: stdout.read(65536), b""):
                    f.write(data)
            rc = stdout.channel.recv_exit_status()
        except Exception as e:
            raise SSHError(str(e))
        if rc != 0:
            raise SSHError("Command failed (%d): %s" % (rc, cmd))

    def exec_stream(self, cmd, callback, timeout=300):
        """Run command, stream output lines to callback."""
        if not self.client:
            raise SSHError("Not connected")
        logger.log_command(cmd)
        try:
            stdin, stdout, stderr = self.client.exec_command(cmd, timeout=timeout)
            for line in iter(stdout.readline, ""):
                callback(line.rstrip("\n"))
            for line in iter(stderr.readline, ""):
                callback("[stderr] " + line.rstrip("\n"))
            rc = stdout.channel.recv_exit_status()
            return rc
        except Exception as e:
            raise SSHError(str(e))

    def put_file(self, local_path, remote_path, progress=None):
        """Upload file via SFTP if available, else SCP via SSH exec + base64 stream."""
        if not self.client:
            raise SSHError("Not connected")
        # try SFTP first
        try:
            sftp = self.client.open_sftp()
            sftp.put(local_path, remote_path, callback=progress)
            sftp.close()
            return True
        except Exception as e:
            logger.logger.warning("SFTP unavailable (%s), falling back to SSH stream", e)
        # fallback: chunked base64 via exec
        import base64
        import os
        size = os.path.getsize(local_path)
        chunk = 4096
        # open remote file for writing via tee
        cmd = "cat > %s" % remote_path
        stdin, stdout, stderr = self.client.exec_command(cmd)
        sent = 0
        with open(local_path, "rb") as f:
            while True:
                data = f.read(chunk)
                if not data:
                    break
                stdin.write(data)
                sent += len(data)
                if progress:
                    progress(sent, size)
        stdin.close()
        stdin.channel.shutdown_write()
        if stdout.channel.recv_exit_status() != 0:
            raise SSHError("Upload failed")
        return True

    def get_file(self, remote_path, local_path, progress=None):
        if not self.client:
            raise SSHError("Not connected")
        try:
            sftp = self.client.open_sftp()
            sftp.get(remote_path, local_path, callback=progress)
            sftp.close()
            return True
        except Exception:
            pass
        # fallback
        cmd = "cat %s" % remote_path
        stdin, stdout, stderr = self.client.exec_command(cmd)
        with open(local_path, "wb") as f:
            while True:
                data = stdout.read(4096)
                if not data:
                    break
                f.write(data)
        return True

    def is_connected(self):
        if not self.client:
            return False
        try:
            self.client.exec_command("echo ok", timeout=5)
            return True
        except Exception:
            self.connected = False
            return False
