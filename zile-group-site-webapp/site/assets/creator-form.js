document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("creator-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("cr-submit");
    const success = document.getElementById("cr-success");
    const error = document.getElementById("cr-error");
    success.style.display = "none";
    error.style.display = "none";
    btn.disabled = true;

    const payload = {
      firstName: document.getElementById("cr-first").value,
      lastName: document.getElementById("cr-last").value,
      email: document.getElementById("cr-email").value,
      phone: document.getElementById("cr-phone").value,
      instagram: document.getElementById("cr-instagram").value,
      tiktok: document.getElementById("cr-tiktok").value,
      niche: document.getElementById("cr-niche").value,
      followers: document.getElementById("cr-followers").value,
      referredBy: document.getElementById("cr-referred").value,
      publicOptIn: document.getElementById("cr-optin").checked,
      acceptedCharter: document.getElementById("cr-charter").checked,
    };

    try {
      const res = await fetch("/api/creator-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("request_failed");
      form.reset();
      success.style.display = "block";
    } catch (err) {
      error.style.display = "block";
    } finally {
      btn.disabled = false;
    }
  });
});
