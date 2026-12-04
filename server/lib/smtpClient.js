import tls from 'tls';

/**
 * Zero-dependency native TLS SMTP client for port 465 (e.g., Gmail App Passwords).
 */
export function sendViaSmtp({ host = 'smtp.gmail.com', port = 465, user, pass, fromName = 'Employee Portal', to, subject, html }) {
  return new Promise((resolve) => {
    const cleanPass = String(pass || '').replace(/\s+/g, '');
    const fromHeader = fromName ? `"${fromName}" <${user}>` : user;

    let step = 0;
    let resolved = false;

    const finish = (result) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeout);
        try {
          socket.end();
        } catch {
          // ignore close errors
        }
        resolve(result);
      }
    };

    const timeout = setTimeout(() => {
      try {
        socket.destroy();
      } catch {
        // ignore destroy errors
      }
      finish({ success: false, message: 'SMTP connection timed out after 15 seconds' });
    }, 15000);

    const socket = tls.connect(
      {
        host,
        port,
        servername: host,
        rejectUnauthorized: false
      },
      () => {
        // TLS connected
      }
    );

    socket.setEncoding('utf-8');

    socket.on('error', (err) => {
      finish({ success: false, message: `SMTP socket error: ${err.message}` });
    });

    socket.on('data', (data) => {
      const lines = data.trim().split('\n');
      const lastLine = lines[lines.length - 1] || '';
      if (lastLine.charAt(3) === '-') return; // wait for final multiline SMTP status line

      const code = parseInt(lastLine.substring(0, 3), 10);

      if (step === 0 && code === 220) {
        step = 1;
        socket.write('EHLO localhost\r\n');
      } else if (step === 1 && code === 250) {
        step = 2;
        socket.write('AUTH LOGIN\r\n');
      } else if (step === 2 && code === 334) {
        step = 3;
        socket.write(`${Buffer.from(user).toString('base64')}\r\n`);
      } else if (step === 3 && code === 334) {
        step = 4;
        socket.write(`${Buffer.from(cleanPass).toString('base64')}\r\n`);
      } else if (step === 4 && (code === 235 || code === 250)) {
        step = 5;
        socket.write(`MAIL FROM:<${user}>\r\n`);
      } else if (step === 5 && code === 250) {
        step = 6;
        socket.write(`RCPT TO:<${to}>\r\n`);
      } else if (step === 6 && code === 250) {
        step = 7;
        socket.write('DATA\r\n');
      } else if (step === 7 && code === 354) {
        step = 8;
        const message = [
          `From: ${fromHeader}`,
          `To: ${to}`,
          `Subject: ${subject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/html; charset=UTF-8',
          '',
          html,
          '.'
        ].join('\r\n');
        socket.write(`${message}\r\n`);
      } else if (step === 8 && code === 250) {
        step = 9;
        socket.write('QUIT\r\n');
        finish({ success: true, message: 'Email delivered via SMTP' });
      } else if (code >= 400) {
        finish({ success: false, message: `SMTP rejected with code ${code}: ${lastLine.trim()}` });
      }
    });
  });
}
