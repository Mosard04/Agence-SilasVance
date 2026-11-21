document.addEventListener("DOMContentLoaded", () => {
  const messagesEl = document.getElementById("calc-messages");
  const valueEl = document.getElementById("calc-value");
  const handledEl = document.getElementById("calc-handled");
  const resultEl = document.getElementById("calc-result");
  if (!messagesEl || !valueEl || !handledEl || !resultEl) return;

  const CONVERSION_RATE = 0.20; // stated assumption, shown to the user in calc.assume.p

  function compute() {
    const messages = Math.max(0, Number(messagesEl.value) || 0);
    const value = Math.max(0, Number(valueEl.value) || 0);
    const handledPct = Math.min(100, Math.max(0, Number(handledEl.value) || 0));

    const unhandledPerDay = messages * (1 - handledPct / 100);
    const monthlyLoss = unhandledPerDay * 30 * CONVERSION_RATE * value;

    resultEl.textContent = "$" + Math.round(monthlyLoss).toLocaleString("en-US");
  }

  [messagesEl, valueEl, handledEl].forEach(el => el.addEventListener("input", compute));
  compute();

  // Low-friction lead capture: reciprocity — we just gave them a number, now we
  // offer to go further, in exchange for just an email (not the full contact form).
  const emailForm = document.getElementById("calc-email-form");
  if (emailForm) {
    emailForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("calc-email").value;
      const successEl = document.getElementById("calc-email-success");
      const btn = emailForm.querySelector("button");
      btn.disabled = true;
      try {
        await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "(via calculateur)",
            email,
            company: "",
            branch: "automation",
            message: `Résultat du calculateur : ${resultEl.textContent} de perte mensuelle estimée (messages/jour: ${messagesEl.value}, valeur commande: ${valueEl.value}, % traités à temps: ${handledEl.value}%).`,
          }),
        });
        emailForm.style.display = "none";
        successEl.style.display = "block";
      } catch (err) {
        btn.disabled = false;
      }
    });
  }
});
