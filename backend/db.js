// backend/db.js
const mysql = require("mysql2");

const pool = mysql.createPool({
  host: "localhost",
  user: "root",       // change to your MySQL user
  password: "",       // change to your MySQL password
  database: "purple",   // change to your database name
  connectionLimit: 10
});

module.exports = pool.promise();
