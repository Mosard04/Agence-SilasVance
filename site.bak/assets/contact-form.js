document.addEventListener("DOMContentLoaded", () => {
  // Pre-select the branch dropdown if arriving from a pricing CTA (?branch=marketing|automation|both)
  const params = new URLSearchParams(window.location.search);
  const branch = params.get("branch");
  if (branch) {
    const select = document.getElementById("c-branch");
    if (select && [...select.options].some(o => o.value === branch)) {
      select.value = branch;
    }
  }

  const form = document.getElementById("contact-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("c-submit");
    const success = document.getElementById("c-success");
    const error = document.getElementById("c-error");
    success.style.display = "none";
    error.style.display = "none";
    btn.disabled = true;

    const payload = {
      name: document.getElementById("c-name").value,
      email: document.getElementById("c-email").value,
      company: document.getElementById("c-company").value,
      branch: document.getElementById("c-branch").value,
      message: document.getElementById("c-message").value,
    };

    try {
      const res = await fetch("/api/leads", {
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
