const express = require("express");
const auth = require("../middleware/auth.js");
const { createUser, getUsers, getUserById, updateUser, deleteUser } = require("../controllers/user.controller.js");
const router = express.Router();
router.post("/", auth, createUser); router.get("/", auth, getUsers); router.get("/:id", auth, getUserById); router.put("/:id", auth, updateUser); router.delete("/:id", auth, deleteUser);
module.exports = router;
