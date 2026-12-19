const express = require("express");
const { logWhatsApp } = require("./WhatsAppActivity/logWhatsApp");
const { tryTemplate } = require("./WhatsAppTemplates/sender");
const router = express.Router();

// The website / app post each alert as free text; it goes out as its approved template by
// SmartGrowth (WhatsAppTemplates). The original text is logged (WhatsApp Activity classifies
// it and masks OTPs); the provider field records which template carried it.
router.post("/send-message", async (req, res) => {
  const { to, message } = req.body || {};
  try {
    if (!to || !message) {
      return res.status(400).json({ error: "Missing 'to' or 'message'" });
    }
    const tpl = await tryTemplate(to, message);
    if (!tpl.ok) {
      logWhatsApp(req, { to, message, data: { via: "template" }, error: tpl.error });
      return res.status(502).json({ error: tpl.error });
    }
    logWhatsApp(req, { to, message, data: tpl.data });
    res.json({ status: "success", via: "template", template: tpl.data.template });
  } catch (err) {
    logWhatsApp(req, { to, message, error: err.message });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
