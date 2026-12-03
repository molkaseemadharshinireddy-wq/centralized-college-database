const express = require('express');
const mysql = require('mysql2');
const path = require('path');
const app = express();

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '#',
  port: Number(process.env.DB_PORT) || 3306,
  database: process.env.DB_NAME || 'CCD'
};

// Set up MySQL connection
const connection = mysql.createConnection(dbConfig);

app.get('/__health/instructor', (req, res) => {
  res.json({ service: 'instructor' });
});

// Connect to MySQL
connection.connect((err) => {
  if (err) throw err;
  console.log('Connected to MySQL');
});

// Set up express middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'instructor.html'));
  });

app.get('/portal.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'portal.css'));
});

app.get('/departments', (req, res) => {
  connection.query(
    'SELECT department_id, department_name FROM department ORDER BY department_name',
    (err, departments) => {
      if (err) {
        console.error('Could not load departments:', err.message);
        res.status(500).send('Could not load departments.');
        return;
      }
      res.json(departments);
    }
  );
});

app.get('/instructors', (req, res) => {
  const sql = `
    SELECT i.instructor_id, i.instructor_name,
      d.department_id, d.department_name
    FROM instructor i
    LEFT JOIN department d ON d.department_id = i.department_id
    ORDER BY i.instructor_name, i.instructor_id
  `;
  connection.query(sql, (err, instructors) => {
    if (err) {
      console.error('Could not load instructor directory:', err.message);
      res.status(500).json({ message: 'Could not load instructor records.' });
      return;
    }
    res.json(instructors);
  });
});

app.get('/student-assignments', async (req, res) => {
  const sql = `
    SELECT students.student_id, students.student_name,
      assignments.instructor_id, instructors.instructor_name
    FROM (
      SELECT student_id, MIN(student_name) AS student_name
      FROM student
      GROUP BY student_id
    ) AS students
    LEFT JOIN student_instructors AS assignments
      ON assignments.student_id = students.student_id
    LEFT JOIN instructor AS instructors
      ON instructors.instructor_id = assignments.instructor_id
    ORDER BY students.student_name, students.student_id
  `;
  try {
    const [students] = await connection.promise().query(sql);
    res.json(students);
  } catch (error) {
    console.error('Could not load student instructor assignments:', error.message);
    res.status(500).json({ message: 'Could not load student assignments.' });
  }
});

app.post('/student-assignments', async (req, res) => {
  const studentId = Number(req.body.student_id);
  const instructorId = Number(req.body.instructor_id);
  if (!Number.isSafeInteger(studentId) || studentId <= 0 ||
      !Number.isSafeInteger(instructorId) || instructorId <= 0) {
    res.status(400).json({ message: 'Choose a valid student and instructor.' });
    return;
  }

  try {
    const database = connection.promise();
    const [students] = await database.query(
      'SELECT student_id FROM student WHERE student_id = ? LIMIT 1',
      [studentId]
    );
    if (students.length === 0) {
      res.status(404).json({ message: `Student ID ${studentId} does not exist.` });
      return;
    }

    const [instructors] = await database.query(
      'SELECT instructor_id FROM instructor WHERE instructor_id = ?',
      [instructorId]
    );
    if (instructors.length === 0) {
      res.status(404).json({ message: `Instructor ID ${instructorId} does not exist.` });
      return;
    }

    await database.query(
      `INSERT INTO student_instructors (student_id, instructor_id)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE instructor_id = VALUES(instructor_id)`,
      [studentId, instructorId]
    );
    res.json({ message: `Instructor assigned to student ${studentId}.` });
  } catch (error) {
    console.error('Could not assign instructor to student:', error.message);
    res.status(500).json({ message: 'Could not save the instructor assignment.' });
  }
});

app.delete('/student-assignments/:studentId', async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    res.status(400).json({ message: 'Enter a valid student ID.' });
    return;
  }

  try {
    const [result] = await connection.promise().query(
      'DELETE FROM student_instructors WHERE student_id = ?',
      [studentId]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ message: `Student ${studentId} has no instructor assignment.` });
      return;
    }
    res.json({ message: `Instructor assignment removed from student ${studentId}.` });
  } catch (error) {
    console.error('Could not remove student instructor assignment:', error.message);
    res.status(500).json({ message: 'Could not remove the instructor assignment.' });
  }
});

// Route for handling form submissions
app.post('/', (req, res) => {
  const { instructor_id, instructor_name, department_id, action } = req.body;

  if (action === 'add') {
    const instructorId = Number(instructor_id);
    const departmentId = Number(department_id);
    const instructorName = typeof instructor_name === 'string' ? instructor_name.trim() : '';

    if (!Number.isInteger(instructorId) || instructorId <= 0 ||
        !Number.isInteger(departmentId) || departmentId <= 0 ||
        !instructorName || instructorName.length > 255) {
      res.status(400).send('Enter a valid instructor ID, instructor name, and department ID.');
      return;
    }

    const sql = 'INSERT INTO instructor (instructor_id, instructor_name, department_id) VALUES (?, ?, ?)';
    connection.query(sql, [instructorId, instructorName, departmentId], (err) => {
      if (err) {
        if (err.code === 'ER_NO_REFERENCED_ROW_2') {
          res.status(400).send(`Department ID ${departmentId} does not exist.`);
          return;
        }
        if (err.code === 'ER_DUP_ENTRY') {
          res.status(409).send(`Instructor ID ${instructorId} already exists.`);
          return;
        }
        console.error('Could not add instructor:', err.message);
        res.status(500).send('Could not add instructor.');
        return;
      }
      console.log('New instructor added to the database');
      res.send('Instructor added successfully.');
    });
  } else if (action === 'delete') {
    const instructorId = Number(instructor_id);
    if (!Number.isInteger(instructorId) || instructorId <= 0) {
      res.status(400).send('Enter a valid instructor ID to delete.');
      return;
    }

    // Check if there are at least 2 instructors in the database
    const sql = 'SELECT COUNT(*) as num_instructors FROM instructor';
    connection.query(sql, (err, result) => {
      if (err) {
        console.error('Could not check instructor count:', err.message);
        res.status(500).send('Could not delete instructor.');
        return;
      }
      const { num_instructors } = result[0];

      if (num_instructors < 2) {
        // Cannot delete instructor if there are fewer than 2 instructors in the database
        console.log('Cannot delete instructor');
        res.send('Cannot delete instructor');
      } else {
        // Delete instructor from the database
        const sql = 'DELETE FROM instructor WHERE instructor_id = ?';
        connection.query(sql, [instructorId], (err) => {
          if (err) {
            if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
              res.status(409).send('This instructor is assigned to students or courses. Remove or change those assignments first.');
              return;
            }
            console.error('Could not delete instructor:', err.message);
            res.status(500).send('Could not delete instructor.');
            return;
          }
          console.log(`Instructor ${instructorId} deleted from the database`);
          res.send('Instructor deleted successfully.');
        });
      }
    });
  } else {
    res.status(400).send('Choose whether to add or delete an instructor.');
  }
});

// Start the server
const port = Number(process.env.INSTRUCTOR_PORT) || 5000;
const server = app.listen(port, () => {
  console.log(`Instructor server started on port ${port}`);
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Instructor service cannot start: port ${port} is already in use. Stop the existing app or set INSTRUCTOR_PORT to a free port.`);
  } else {
    console.error('Instructor service failed to start:', error.message);
  }
  process.exit(1);
});
