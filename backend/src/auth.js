const jwt = require("jsonwebtoken");

function signToken(user, secret) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      city: user.city,
    },
    secret,
    { expiresIn: "7d" }
  );
}

function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({ message: "Authentication required." });
    }

    try {
      req.user = jwt.verify(token, secret);
      return next();
    } catch {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  };
}

module.exports = {
  signToken,
  requireAuth,
};
