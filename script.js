const express = require('express');
const mysql = require('mysql2');
const nodemailer = require('nodemailer');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { promisify } = require('util');
const app = express();
const scrypt = promisify(crypto.scrypt);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.get('/__health/student', (req, res) => {
  res.json({ service: 'student' });
});

function allowDashboardRequest(req, res) {
  const origin = req.get('origin');
  if (origin === 'null') {
    res.set('Access-Control-Allow-Origin', '*');
  } else if (origin) {
    try {
      const url = new URL(origin);
      if (url.protocol !== 'http:' ||
          (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1')) {
        res.status(403).json({ message: 'Dashboard data is available only from local pages.' });
        return false;
      }
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
    } catch (error) {
      res.status(400).json({ message: 'Invalid request origin.' });
      return false;
    }
  }
  return true;
}

app.get('/dashboard/stats', (req, res) => {
  if (!allowDashboardRequest(req, res)) return;

  const sql = `
    SELECT
      (SELECT COUNT(DISTINCT student_id) FROM student) AS students,
      (SELECT COUNT(*) FROM courses) AS courses,
      (SELECT COUNT(*) FROM instructor) AS instructors,
      (SELECT COUNT(*) FROM department) AS departments
  `;

  db.query(sql, (err, rows) => {
    if (err) {
      console.error('Could not load dashboard totals:', err.message);
      res.status(500).json({ message: 'Could not load dashboard totals.' });
      return;
    }
    res.json(rows[0]);
  });
});

app.get('/dashboard/enrollment-years', (req, res) => {
  if (!allowDashboardRequest(req, res)) return;

  const sql = `
    SELECT year, COUNT(DISTINCT student_id) AS students
    FROM student
    WHERE year IS NOT NULL
    GROUP BY year
    ORDER BY year DESC
    LIMIT 6
  `;
  db.query(sql, (err, rows) => {
    if (err) {
      console.error('Could not load admissions by year:', err.message);
      res.status(500).json({ message: 'Could not load admissions by year.' });
      return;
    }
    res.json(rows);
  });
});

const dashboardServices = [
  { name: 'Students', service: 'student', port: Number(process.env.PORT) || 3000 },
  { name: 'Search', service: 'search', port: Number(process.env.SEARCH_PORT) || 4000 },
  { name: 'Instructors', service: 'instructor', port: Number(process.env.INSTRUCTOR_PORT) || 5000 }
];

function checkDashboardService(item) {
  return new Promise(resolve => {
    let body = '';
    const request = http.get({
      hostname: '127.0.0.1',
      port: item.port,
      path: `/__health/${item.service}`,
      timeout: 1500
    }, response => {
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 128) request.destroy();
      });
      response.on('end', () => {
        resolve({
          name: item.name,
          online: response.statusCode === 200 && body === JSON.stringify({ service: item.service })
        });
      });
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve({ name: item.name, online: false }));
  });
}

app.get('/dashboard/services', async (req, res) => {
  if (!allowDashboardRequest(req, res)) return;
  try {
    const services = await Promise.all(dashboardServices.map(checkDashboardService));
    res.json(services);
  } catch (error) {
    console.error('Could not check portal services:', error.message);
    res.status(500).json({ message: 'Could not check portal services.' });
  }
});

app.use('/auth', (req, res, next) => {
  const origin = req.get('origin');
  if (origin) {
    try {
      const url = new URL(origin);
      const isLocalOrigin = url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
      if (isLocalOrigin) {
        res.set('Access-Control-Allow-Origin', origin);
        res.set('Vary', 'Origin');
        res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Content-Type');
      }
    } catch (error) {
      res.status(400).json({ message: 'Invalid request origin.' });
      return;
    }
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'Manshisahu12',
  port: Number(process.env.DB_PORT) || 3306,
  database: process.env.DB_NAME || 'CCD'
};

const db = mysql.createConnection(dbConfig);
const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpUser = process.env.SMTP_USER || 'ms4496101@gmail.com';
const smtpFrom = process.env.SMTP_FROM || `CCD Portal <${smtpUser}>`;
const resetOtpSecret = process.env.RESET_OTP_SECRET || crypto.randomBytes(32).toString('hex');
const resetMailerReady = Boolean(
  smtpHost &&
  Number.isInteger(smtpPort) &&
  smtpPort > 0 &&
  smtpPort <= 65535 &&
  process.env.SMTP_PASS &&
  smtpUser &&
  smtpFrom &&
  resetOtpSecret.length >= 32
);
const resetMailer = resetMailerReady
  ? nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: smtpUser,
      pass: process.env.SMTP_PASS
    }
  })
  : null;

function queryDatabase(sql, values) {
  return new Promise((resolve, reject) => {
    db.query(sql, values, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(rows);
    });
  });
}

async function verifyPassword(password, passwordHash) {
  const [saltHex, hashHex] = passwordHash.split(':');
  if (!/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{128}$/i.test(hashHex)) {
    throw new Error('Stored password hash has an invalid format.');
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expectedHash = Buffer.from(hashHex, 'hex');
  const actualHash = await scrypt(password, salt, expectedHash.length);
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

db.connect((err) => {
  if (err) {
    console.error('Error connecting to MySQL database: ' + err.stack);
    return;
  }
  console.log('Connected to MySQL database with connection ID ' + db.threadId);
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'addStudent.html'));
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'login.html'));
});

app.get('/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/aboutCollege.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'aboutCollege.html'));
});

app.get('/style1.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'style1.css'));
});

app.get('/portal.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'portal.css'));
});

app.get('/style.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'style.css'));
});

app.get('/tree.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'tree.js'));
});

app.get('/departments.json', (req, res) => {
  res.sendFile(path.join(__dirname, 'departments.json'));
});

app.get('/node_modules/animejs/lib/anime.min.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'node_modules', 'animejs', 'lib', 'anime.min.js'));
});

app.post('/auth/register', async (req, res) => {
  const username = typeof req.body.username === 'string'
    ? req.body.username.trim().toLowerCase()
    : '';
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    res.status(400).json({
      message: 'Username must be 3–32 characters using letters, numbers, or underscores.'
    });
    return;
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter a valid email address.' });
    return;
  }
  if (password.length < 10 || password.length > 128) {
    res.status(400).json({ message: 'Password must be between 10 and 128 characters.' });
    return;
  }

  try {
    const salt = crypto.randomBytes(16);
    const derivedKey = await scrypt(password, salt, 64);
    const passwordHash = `${salt.toString('hex')}:${derivedKey.toString('hex')}`;
    db.query(
      'INSERT INTO app_users (username, email, password_hash) VALUES (?, ?, ?)',
      [username, email, passwordHash],
      err => {
        if (err) {
          if (err.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ message: 'That username or email is already registered.' });
            return;
          }
          console.error('Could not register account:', err.message);
          res.status(500).json({ message: 'Could not create the account.' });
          return;
        }
        res.status(201).json({ message: 'Account created. You can now log in.' });
      }
    );
  } catch (error) {
    console.error('Could not secure new account password:', error.message);
    res.status(500).json({ message: 'Could not create the account.' });
  }
});

app.post('/auth/link-email', (req, res) => {
  const username = typeof req.body.username === 'string'
    ? req.body.username.trim().toLowerCase()
    : '';
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    res.status(400).json({ message: 'Enter your account username.' });
    return;
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter a valid email address.' });
    return;
  }
  if (!password || password.length > 128) {
    res.status(401).json({ message: 'Invalid username or password.' });
    return;
  }

  db.query(
    'SELECT user_id, password_hash FROM app_users WHERE username = ?',
    [username],
    async (err, users) => {
      if (err) {
        console.error('Could not look up account for email linking:', err.message);
        res.status(500).json({ message: 'Could not link the email address.' });
        return;
      }
      if (users.length !== 1) {
        res.status(401).json({ message: 'Invalid username or password.' });
        return;
      }

      try {
        const passwordMatches = await verifyPassword(password, users[0].password_hash);
        if (!passwordMatches) {
          res.status(401).json({ message: 'Invalid username or password.' });
          return;
        }

        db.query(
          'UPDATE app_users SET email = ? WHERE user_id = ?',
          [email, users[0].user_id],
          updateError => {
            if (updateError) {
              if (updateError.code === 'ER_DUP_ENTRY') {
                res.status(409).json({ message: 'That email address is already linked to an account.' });
                return;
              }
              console.error('Could not save account email:', updateError.message);
              res.status(500).json({ message: 'Could not link the email address.' });
              return;
            }
            res.json({ message: 'Email linked. You can now log in with this email address.' });
          }
        );
      } catch (error) {
        console.error('Could not verify account password for email linking:', error.message);
        res.status(500).json({ message: 'Could not link the email address.' });
      }
    }
  );
});

app.post('/auth/login', (req, res) => {
  const identifierValue = typeof req.body.identifier === 'string'
    ? req.body.identifier
    : req.body.username;
  const identifier = typeof identifierValue === 'string'
    ? identifierValue.trim().toLowerCase()
    : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!identifier || !password || password.length > 128) {
    res.status(401).json({ message: 'Invalid username or password.' });
    return;
  }

  const invalidCredentialsMessage = identifier.includes('@')
    ? 'Invalid username or password. If this is an older account, link the email address to your account first.'
    : 'Invalid username or password.';

  db.query(
    'SELECT password_hash FROM app_users WHERE username = ? OR LOWER(email) = ?',
    [identifier, identifier],
    async (err, users) => {
      if (err) {
        console.error('Could not look up account:', err.message);
        res.status(500).json({ message: 'Could not log in.' });
        return;
      }
      if (users.length !== 1) {
        res.status(401).json({ message: invalidCredentialsMessage });
        return;
      }

      try {
        const passwordMatches = await verifyPassword(password, users[0].password_hash);
        if (!passwordMatches) {
          res.status(401).json({ message: invalidCredentialsMessage });
          return;
        }
        res.json({ message: 'Login successful.' });
      } catch (error) {
        console.error('Could not verify account password:', error.message);
        res.status(500).json({ message: 'Could not log in.' });
      }
    }
  );
});

app.post('/auth/password-reset/request', async (req, res) => {
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter a valid email address.' });
    return;
  }
  if (!resetMailerReady) {
    console.error('Password reset email is not configured. Set SMTP_PASS to a Gmail app password and ensure RESET_OTP_SECRET is at least 32 characters.');
    res.status(503).json({
      message: 'Email is not set up yet. Add SMTP_PASS=<Gmail App Password> to the project root .env file, then restart the app with npm start.'
    });
    return;
  }

  try {
    const users = await queryDatabase(
      'SELECT user_id, email FROM app_users WHERE LOWER(email) = ?',
      [email]
    );
    if (users.length === 0) {
      res.json({ message: 'If an account with that email exists, a verification code has been sent.' });
      return;
    }

    const user = users[0];
    const otp = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    const otpHash = crypto.createHmac('sha256', resetOtpSecret)
      .update(`${user.user_id}:${otp}`)
      .digest('hex');
    const claim = await queryDatabase(
      `INSERT INTO password_reset_otps (user_id, otp_hash, expires_at, attempts, sent_at)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), 0, NOW())
       ON DUPLICATE KEY UPDATE
         otp_hash = IF(sent_at <= DATE_SUB(NOW(), INTERVAL 60 SECOND), VALUES(otp_hash), otp_hash),
         reset_token_hash = IF(sent_at <= DATE_SUB(NOW(), INTERVAL 60 SECOND), NULL, reset_token_hash),
         expires_at = IF(sent_at <= DATE_SUB(NOW(), INTERVAL 60 SECOND), VALUES(expires_at), expires_at),
         attempts = IF(sent_at <= DATE_SUB(NOW(), INTERVAL 60 SECOND), 0, attempts),
         sent_at = IF(sent_at <= DATE_SUB(NOW(), INTERVAL 60 SECOND), VALUES(sent_at), sent_at)`,
      [user.user_id, otpHash]
    );
    if (claim.affectedRows === 0) {
      res.json({ message: 'If an account with that email exists, a verification code has been sent.' });
      return;
    }

    try {
      await resetMailer.sendMail({
        from: smtpFrom,
        to: user.email,
        subject: 'Your CCD Portal password reset code',
        text: `Your CCD Portal verification code is ${otp}. It expires in 10 minutes. If you did not request a password reset, you can ignore this email.`
      });
    } catch (error) {
      await queryDatabase(
        'DELETE FROM password_reset_otps WHERE user_id = ? AND otp_hash = ?',
        [user.user_id, otpHash]
      );
      throw error;
    }

    res.json({ message: 'If an account with that email exists, a verification code has been sent.' });
  } catch (error) {
    console.error('Could not send password reset code:', error.message);
    res.status(500).json({ message: 'Could not send a password reset code. Please try again later.' });
  }
});

app.post('/auth/password-reset/verify', async (req, res) => {
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const otp = typeof req.body.otp === 'string' ? req.body.otp.trim() : '';

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter a valid email address.' });
    return;
  }
  if (!/^\d{6}$/.test(otp)) {
    res.status(400).json({ message: 'Enter the six-digit verification code.' });
    return;
  }
  if (!resetMailerReady) {
    res.status(503).json({ message: 'Password reset email is not configured on this server.' });
    return;
  }

  try {
    const users = await queryDatabase(
      'SELECT user_id FROM app_users WHERE LOWER(email) = ?',
      [email]
    );
    if (users.length !== 1) {
      res.status(400).json({ message: 'The verification code is invalid or expired.' });
      return;
    }

    const userId = users[0].user_id;
    const records = await queryDatabase(
      'SELECT otp_hash FROM password_reset_otps WHERE user_id = ? AND expires_at > NOW() AND attempts < 5 AND reset_token_hash IS NULL',
      [userId]
    );
    if (records.length !== 1 || !/^[a-f0-9]{64}$/i.test(records[0].otp_hash)) {
      res.status(400).json({ message: 'The verification code is invalid or expired.' });
      return;
    }

    const expectedHash = Buffer.from(records[0].otp_hash, 'hex');
    const submittedHash = crypto.createHmac('sha256', resetOtpSecret)
      .update(`${userId}:${otp}`)
      .digest();
    if (!crypto.timingSafeEqual(expectedHash, submittedHash)) {
      await queryDatabase(
        'UPDATE password_reset_otps SET attempts = attempts + 1 WHERE user_id = ? AND expires_at > NOW() AND attempts < 5 AND reset_token_hash IS NULL',
        [userId]
      );
      res.status(400).json({ message: 'The verification code is invalid or expired.' });
      return;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenHash = crypto.createHmac('sha256', resetOtpSecret)
      .update(`${userId}:${resetToken}`)
      .digest('hex');
    const verified = await queryDatabase(
      'UPDATE password_reset_otps SET reset_token_hash = ? WHERE user_id = ? AND otp_hash = ? AND expires_at > NOW() AND attempts < 5 AND reset_token_hash IS NULL',
      [resetTokenHash, userId, records[0].otp_hash]
    );
    if (verified.affectedRows !== 1) {
      res.status(400).json({ message: 'The verification code is invalid or expired.' });
      return;
    }

    res.json({
      message: 'Verification successful. Choose a new password.',
      resetToken
    });
  } catch (error) {
    console.error('Could not verify password reset code:', error.message);
    res.status(500).json({ message: 'Could not verify the code. Please try again.' });
  }
});

app.post('/auth/password-reset/confirm', async (req, res) => {
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const resetToken = typeof req.body.resetToken === 'string' ? req.body.resetToken.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter a valid email address.' });
    return;
  }
  if (!/^[a-f0-9]{64}$/i.test(resetToken)) {
    res.status(400).json({ message: 'Verify your email code before choosing a new password.' });
    return;
  }
  if (password.length < 10 || password.length > 128) {
    res.status(400).json({ message: 'Password must be between 10 and 128 characters.' });
    return;
  }
  if (!resetMailerReady) {
    res.status(503).json({ message: 'Password reset email is not configured on this server.' });
    return;
  }

  try {
    const users = await queryDatabase(
      'SELECT user_id FROM app_users WHERE LOWER(email) = ?',
      [email]
    );
    if (users.length !== 1) {
      res.status(400).json({ message: 'Email verification is invalid or expired.' });
      return;
    }

    const userId = users[0].user_id;
    const salt = crypto.randomBytes(16);
    const derivedKey = await scrypt(password, salt, 64);
    const passwordHash = `${salt.toString('hex')}:${derivedKey.toString('hex')}`;
    const resetTokenHash = crypto.createHmac('sha256', resetOtpSecret)
      .update(`${userId}:${resetToken}`)
      .digest('hex');
    const consumed = await queryDatabase(
      'DELETE FROM password_reset_otps WHERE user_id = ? AND reset_token_hash = ? AND expires_at > NOW() AND attempts < 5',
      [userId, resetTokenHash]
    );
    if (consumed.affectedRows !== 1) {
      res.status(400).json({ message: 'Email verification is invalid or expired.' });
      return;
    }

    await queryDatabase(
      'UPDATE app_users SET password_hash = ? WHERE user_id = ?',
      [passwordHash, userId]
    );
    res.json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (error) {
    console.error('Could not reset account password:', error.message);
    res.status(500).json({ message: 'Could not reset the password. Please try again.' });
  }
});

app.use('/auth', (req, res) => {
  res.status(404).json({ message: 'Authentication endpoint not found.' });
});

app.get('/courses', (req, res) => {
  const sql = `
    SELECT c.course_id, c.course_name, d.department_name
    FROM courses c
    JOIN department d ON d.department_id = c.department_id
    LEFT JOIN instructor i ON i.instructor_id = c.instructor_id
    WHERE c.instructor_id IS NULL OR i.department_id = c.department_id
    ORDER BY d.department_name, c.course_name
  `;

  db.query(sql, (err, courses) => {
    if (err) {
      console.error('Could not load courses:', err.message);
      res.status(500).send('Could not load courses.');
      return;
    }
    res.json(courses);
  });
});

app.post('/submit', (req, res) => {
  const studentId = Number(req.body.student_id);
  const courseId = Number(req.body.course_id);
  const studentName = typeof req.body.student_name === 'string' ? req.body.student_name.trim() : '';
  const year = Number(req.body.year);
  const age = Number(req.body.age);
  const address = typeof req.body.address === 'string' ? req.body.address.trim() : '';
  const currentYear = new Date().getFullYear();

  if (!Number.isInteger(studentId) || studentId <= 0 ||
      !Number.isInteger(courseId) || courseId <= 0 ||
      !studentName || studentName.length > 255 ||
      !Number.isInteger(year) || year <= 0 || year > currentYear ||
      !Number.isInteger(age) || age <= 0 || age > 120 ||
      !address || address.length > 255) {
    res.status(400).send('Enter valid student details and select a course.');
    return;
  }

  const courseSql = `
    SELECT c.course_id
    FROM courses c
    JOIN department d ON d.department_id = c.department_id
    LEFT JOIN instructor i ON i.instructor_id = c.instructor_id
    WHERE c.course_id = ?
      AND (c.instructor_id IS NULL OR i.department_id = c.department_id)
  `;
  db.query(courseSql, [courseId], (courseError, courses) => {
    if (courseError) {
      console.error('Could not validate selected course:', courseError.message);
      res.status(500).send('Could not validate the selected course.');
      return;
    }
    if (courses.length === 0) {
      res.status(400).send('The selected course is unavailable or has mismatched department data. Choose another course.');
      return;
    }

    const sql = 'INSERT INTO student (student_id, course_id, student_name, year,age,address) VALUES (?, ?, ?, ?, ?, ?)';
    const values = [studentId, courseId, studentName, year, age, address];

    db.query(sql, values, (err, result) => {
      if (err) {
        if (err.code === 'ER_NO_REFERENCED_ROW_2') {
          res.status(400).send(`Course ID ${courseId} does not exist. Run npm run db:setup and try again.`);
          return;
        }
        if (err.code === 'ER_DUP_ENTRY') {
          res.status(409).send('This student is already enrolled in the selected course.');
          return;
        }
        console.error('Error inserting student into MySQL database:', err.message);
        res.status(500).send('Error inserting student data into the database.');
        return;
      }
      console.log('Data inserted into MySQL database with ID ' + result.insertId);
      res.send('Student data inserted successfully');
    });
  });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Student service cannot start: port ${port} is already in use. Stop the existing app or set PORT to a free port.`);
  } else {
    console.error('Student service failed to start:', error.message);
  }
  process.exit(1);
});
