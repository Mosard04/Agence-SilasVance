document.addEventListener("DOMContentLoaded", () => {
  const messagesEl = document.getElementById("demo-messages");
  const formEl = document.getElementById("demo-form");
  const inputEl = document.getElementById("demo-input");
  const resetBtn = document.getElementById("demo-reset");
  if (!messagesEl || !formEl) return;

  const CREOLE_HINTS = ["mwen", "ou ", "byen", "wi", "non", "kijan", "mèsi", "mesi", "tanpri", "kob", "achte", "vle", "kès", "konbyen"];

  const STEPS = [
    { key: "greeting", fr: "Bonjour ! Bienvenue chez Boutique Lakay 👋 Que puis-je faire pour vous aujourd'hui ?", ht: "Bonjou! Byenveni nan Boutique Lakay 👋 Kijan mwen ka ede w jodi a?" },
    { key: "product", fr: "Super ! Quel produit vous intéresse ?", ht: "Anfòm! Ki pwodwi ou enterese?" },
    { key: "quantity", fr: "Très bien. Quelle quantité souhaitez-vous ?", ht: "Oke. Konbyen ou vle achte?" },
    { key: "address", fr: "Parfait. Quelle est votre adresse de livraison ?", ht: "Pafè. Ki adrès pou livrezon an?" },
    { key: "payment", fr: "Comment souhaitez-vous payer ? (cash, MonCash, carte)", ht: "Kijan ou vle peye? (kach, MonCash, kat)" },
    { key: "confirm", fr: "Merci ! Voici le récapitulatif de votre commande — un membre de notre équipe vous recontacte pour finaliser la livraison. 🎉", ht: "Mèsi! Men rekapitilasyon kòmand ou — yon manm ekip nou ap kontakte w pou livrezon an. 🎉" },
  ];

  let stepIndex = -1; // -1 = not started yet

  function isCreole(text) {
    const lower = " " + text.toLowerCase() + " ";
    return CREOLE_HINTS.some(hint => lower.includes(hint));
  }

  function bubble(text, who) {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.justifyContent = who === "user" ? "flex-end" : "flex-start";
    const b = document.createElement("div");
    b.style.maxWidth = "78%";
    b.style.padding = "9px 13px";
    b.style.borderRadius = "14px";
    b.style.fontSize = "14px";
    b.style.lineHeight = "1.4";
    if (who === "user") {
      b.style.background = "var(--auto)";
      b.style.color = "#06201d";
      b.style.borderBottomRightRadius = "4px";
    } else {
      b.style.background = "var(--surface-2)";
      b.style.color = "var(--text)";
      b.style.border = "1px solid var(--line)";
      b.style.borderBottomLeftRadius = "4px";
    }
    b.textContent = text;
    row.appendChild(b);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function typingIndicator() {
    const row = bubble("···", "bot");
    return row;
  }

  function botSay(text, delay = 550) {
    const typing = typingIndicator();
    return new Promise(resolve => {
      setTimeout(() => {
        typing.remove();
        bubble(text, "bot");
        resolve();
      }, delay);
    });
  }

  function startDemo() {
    messagesEl.innerHTML = "";
    stepIndex = 0;
    botSay(STEPS[0].fr);
  }

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (!text) return;
    inputEl.value = "";
    bubble(text, "user");

    const creole = isCreole(text);

    if (stepIndex < 0) { startDemo(); return; }

    if (stepIndex >= STEPS.length - 1) {
      await botSay(creole
        ? "Demo a fini — klike \"Recommencer\" pou eseye ankò."
        : "La démo est terminée — cliquez sur « Recommencer » pour réessayer.");
      return;
    }

    stepIndex += 1;
    const step = STEPS[stepIndex];
    await botSay(creole ? step.ht : step.fr);
  });

  resetBtn.addEventListener("click", startDemo);

  startDemo();
});
