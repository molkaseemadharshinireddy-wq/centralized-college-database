# Centralized College Database

**SEPM Project — MNNIT Allahabad | Semester 5**

## Project Team

1. Manshi Sahu
2. M. Dharshini
3. Khushi Chauhan
4. Mahak Garg

## Overview

The **Centralized College Database** is a database management system project designed to store, organize, and retrieve college student and course information through a centralized database. The project includes a Node.js backend, a MySQL database, and a web-based interface.

## Technology Stack

- **Backend:** Node.js, Express.js
- **Database:** MySQL
- **Frontend:** HTML, CSS, JavaScript
- **Data visualization:** D3.js (for visualizing the college structure)
- **Animations and effects:** anime.js (for particle effects on the main page and login page)

## Project Preview

### 1. Main Page
![Main Page](screenshots/main_page.png)

### 2. Login Portal
![Login Portal](screenshots/login%20portal.png)

### 3. Add Student Form
![Add Student Form](screenshots/Add%20student.png)

### 4. Add/Delete Instructor
![Add/Delete Instructor](screenshots/add_delete_instructor.png)

### 5. Search Database
![Search Database](screenshots/search%20filter.png)
## Project Abstract

Colleges have multiple academic departments, such as English, Mathematics, History, and Physics. Each department may offer several courses, and an instructor may be qualified to teach more than one course. Similarly, students may enroll in multiple courses.

The Centralized College Database aims to manage this information in one place. It stores student, department, course, instructor, and enrollment details and supports searching for student records by name and admission year. The database design must also account for course scheduling so that a course has an assigned instructor and students are not enrolled in overlapping classes.

## Project Objectives

- Maintain centralized records for students, courses, departments, and instructors.
- Allow authorized administrators to add and manage student records.
- Retrieve current and historical student information for up to five years.
- Search for students by name and year of admission.
- Represent relationships among departments, courses, instructors, and students in a structured relational database.
- Provide a user-friendly web interface connected to the MySQL database.

## Project Problem Statement

Student and academic information can be difficult to maintain when it is spread across separate records. This project proposes a centralized database that allows an administrator to enter, manage, and retrieve student information efficiently.

The system should support multiple departments and courses, allow instructors to teach more than one course, and allow students to enroll in multiple courses. Course scheduling should prevent a student from being assigned to two courses that overlap in time.

## Functional Requirements

### 1. Add Student Records

- The administrator can enter a student's details through a form.
- Student information may include name, age, address, course or enrollment details, and year of admission.
- The system validates the entered information before saving it.
- After submission, the system stores the student record in the MySQL database and provides a success or error message.

### 2. View Current and Historical Student Records

- The administrator can view records for current students and students from previous batches.
- The system supports retrieval of records for up to the previous five years.
- Records can be filtered by admission year or other available fields.

### 3. Search Student Records

- The administrator can filter student records using department, instructor, course, student, and academic-year dropdowns populated from the database.
- The administrator can combine filters or leave them set to “All” to broaden the results.
- Search results display matching student details in a readable format.

### 4. Manage Academic Information

- Store and organize department, course, instructor, and student enrollment information.
- Allow one instructor to be associated with multiple courses where appropriate.
- Allow students to enroll in multiple courses.
- Store course schedule information so that overlapping enrollments can be identified or prevented.

### 5. Database Connectivity

- The Node.js/Express backend connects to the MySQL database.
- The application reports connection or query errors appropriately.
- Database operations use validated inputs and parameterized queries.

## Database Design Requirements

The database design should include the following deliverables:

1. **ER diagram:** Show the entities, attributes, relationships, and cardinalities.
2. **Key attributes:** Identify primary keys and foreign keys for each entity.
3. **Non-key attributes:** Identify descriptive attributes that are not keys.
4. **Relational schema:** Convert the ER model into relational tables and define the relationships.
5. **Constraints:** Define appropriate primary-key, foreign-key, uniqueness, and validation constraints.
6. **Scheduling rules:** Define how course times and instructor assignments are represented and how overlapping student schedules are handled.

### Suggested Core Entities

The final entities and attributes should be confirmed in the ER diagram and relational schema. A reasonable starting point is:

- **Student:** student ID, name, age, address, admission year.
- **Department:** department ID, department name.
- **Course:** course ID, course name, duration, department ID.
- **Instructor:** instructor ID, instructor name, department ID.
- **Enrollment:** student ID, course ID, academic year or semester.
- **Teaching Assignment / Course Schedule:** instructor, course, time slot, and relevant academic term.

The exact table structure may be adjusted to match the project's implementation and requirements.

## System Workflow

1. The administrator opens the web application.
2. The administrator enters student details in the relevant form.
3. The frontend sends the submitted data to the Node.js/Express backend.
4. The backend validates the input and executes parameterized SQL queries.
5. MySQL stores or retrieves the requested records.
6. The backend returns the result to the frontend.
7. The frontend displays a confirmation, student details, or an appropriate error message.

## Installation and Setup

### Prerequisites

Install the following software:

- Node.js and npm
- MySQL Server
- MySQL Workbench (optional, for database administration)

### 1. Clone or Download the Project

Open a terminal in the project directory:

```bash
cd path/to/Centralized-College-Database
```

### 2. Install Node.js Dependencies

If the repository contains a `package.json`, run:

```bash
npm install
```

The project dependencies, including Express and the `mysql2` driver used by the server scripts, are listed in `package.json`.

### 3. Configure the Database

1. Start MySQL Server. The configured MySQL account must be allowed to create databases and tables.
2. The `npm start` command creates the `CCD` database (or the database selected by `DB_NAME`), any missing tables, the default departments (IDs 1-5), and the 20 courses shown in the student form. Course records are added without an assigned instructor; existing department and course records are preserved.
3. Configure the database connection using environment variables before starting the app. The defaults are `DB_HOST=localhost`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=#`, and `DB_NAME=CCD`. `npm start` loads variables from a `.env` file in the project root before initializing the database and starting the services. Existing shell environment variables take precedence.
4. Avoid committing real credentials to version control. The root `.env` file is ignored by Git.

Example environment variables:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=your_mysql_username
DB_PASSWORD=your_mysql_password
DB_NAME=CCD
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=ms4496101@gmail.com
SMTP_PASS=your_16_character_google_app_password
SMTP_FROM=CCD Portal <ms4496101@gmail.com>
RESET_OTP_SECRET=your_private_random_value_at_least_32_characters
```

Password reset uses `ms4496101@gmail.com` as the default sender. For this project, add `SMTP_PASS=your_16_character_google_app_password` to the root `.env` file; the sender address, SMTP host, and port are already configured by default. A normal Gmail password will not work. Create an app password in your Google Account after enabling 2-Step Verification. Restart the app with `npm start` after saving `.env`. `RESET_OTP_SECRET` is optional (a random secret is generated at startup); set a private value of at least 32 characters and keep it stable between restarts if you want outstanding codes to remain valid. Never commit these credentials. The app emails a six-digit code to the account's linked email address. Codes expire after 10 minutes, can only be attempted five times, and are limited to one email per account each minute.

On Windows PowerShell, set the values for the current terminal session, for example:

```powershell
$env:DB_USER = "your_mysql_username"
$env:DB_PASSWORD = "your_mysql_password"
```

### 4. Start the Application

From the project directory, install the dependencies and start all three application servers:

```bash
npm install
npm start
```

The startup script initializes the database and starts the student, search, and instructor services on ports 3000, 4000, and 5000. You can override these ports with `PORT`, `SEARCH_PORT`, and `INSTRUCTOR_PORT`. If you run `npm start` again while this app's services are already running, the launcher reuses them instead of failing or starting duplicates. If a port is occupied by another application, stop that application or configure a different port. Open `index.html` in your browser to access the homepage:

```text
index.html
```

To initialize the database without starting the servers, run `npm run db:setup`. This also adds any missing default departments and courses, making the student form's course IDs valid.

The login page supports account registration with a username, email address, and password. Users can log in with either their username or a linked email address (email matching is case-insensitive). Existing accounts do not have an email address automatically assigned: from the login page, select **Link an email address**, enter the account's existing username and password, then enter the email address to link. After it is linked, use that email address and the same password to log in. Select **Forgot password?** to request a verification code at the linked email address. Enter and verify the code first; the form then asks you to choose a new password. Startup adds missing authentication tables and email indexes without deleting existing accounts. Passwords are stored as salted hashes. Registration and login do not currently restrict direct access to the application's other pages or API endpoints.

To assign an instructor to an individual student, open **Instructors** and use **Assign instructors to students**. Choose a student and instructor, then click **Assign / Update Instructor**. This assignment is per student and does not change other students in the same course. A per-student assignment takes precedence over the course's instructor; students without one continue to show the course instructor, if set. Use **Remove assignment** to clear the individual assignment. Refresh the student list after adding new students.

## Security and Data Integrity

- Restrict student-record management to authorized administrators.
- Validate all input on the backend.
- Use parameterized SQL queries to reduce SQL injection risk.
- Store database credentials outside source code.
- Apply appropriate database privileges instead of using an administrative account for normal application access.
- Preserve data integrity with primary keys, foreign keys, and suitable constraints.

## Future Enhancements

- Role-based access for administrators and other authorized users.
- Improved search filters and pagination.
- Export student records to CSV or PDF.
- Reporting by department, course, and admission year.
- More detailed course scheduling and conflict detection.

## Project Deliverables

- ER diagram
- Identification of key and non-key attributes
- Relational schema and database constraints
- MySQL database implementation
- Frontend and backend implementation
- Verified Node.js–MySQL connectivity
- Testing of student entry, search, and historical record retrieval

## Acknowledgements

Developed as a Semester 5 SEPM project at **Motilal Nehru National Institute of Technology Allahabad (MNNIT Allahabad)**.

---

**Project members:** Manshi Sahu, M. Dharshini, Khushi Chauhan, and Mahak Garg.
