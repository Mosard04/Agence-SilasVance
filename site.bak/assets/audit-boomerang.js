document.addEventListener("DOMContentLoaded", () => {
  const answers = { company: "", website: "", challenge: null, revenue: null, wantsZoom: null, objection: null, email: "" };

  // The visible sequence adapts: step 5 (objection) only appears if Q4 = "non".
  function getSequence() {
    const seq = [1, 2, 3, 4];
    if (answers.wantsZoom === false) seq.push(5);
    seq.push(6);
    return seq;
  }

  let pos = 0; // index into getSequence()

  const stepEls = {};
  document.querySelectorAll(".wiz-step").forEach(el => { stepEls[el.dataset.step] = el; });
  const progressFill = document.getElementById("progress-fill");
  const stepLabel = document.getElementById("step-label");
  const btnBack = document.getElementById("btn-back");
  const btnNext = document.getElementById("btn-next");
  const wizNav = document.getElementById("wiz-nav");

  function currentStepNum() { return getSequence()[pos]; }

  function render() {
    Object.values(stepEls).forEach(el => el.classList.add("wiz-hidden"));
    const step = currentStepNum();
    stepEls[step].classList.remove("wiz-hidden");

    const seq = getSequence();
    const totalVisible = seq.length; // does not count the final "result" screen
    stepLabel.textContent = `Question ${pos + 1} / ${totalVisible}`;
    progressFill.style.width = `${Math.round(((pos + 1) / totalVisible) * 100)}%`;

    btnBack.style.visibility = pos === 0 ? "hidden" : "visible";
    btnNext.textContent = pos === seq.length - 1 ? "Envoyer →" : "Suivant →";
    validateNext();
  }

  function validateNext() {
    const step = currentStepNum();
    let valid = false;
    if (step === 1) valid = document.getElementById("q1-company").value.trim().length > 0;
    else if (step === 2) valid = !!document.querySelector('input[name="q2"]:checked');
    else if (step === 3) valid = !!document.querySelector('input[name="q3"]:checked');
    else if (step === 4) valid = !!document.querySelector('input[name="q4"]:checked');
    else if (step === 5) valid = !!document.querySelector('input[name="q5"]:checked');
    else if (step === 6) valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(document.getElementById("q6-email").value.trim());
    btnNext.disabled = !valid;
  }

  document.addEventListener("input", validateNext);
  document.addEventListener("change", validateNext);

  function collectStep(step) {
    if (step === 1) {
      answers.company = document.getElementById("q1-company").value.trim();
      answers.website = document.getElementById("q1-website").value.trim();
    } else if (step === 2) {
      answers.challenge = document.querySelector('input[name="q2"]:checked').value;
    } else if (step === 3) {
      answers.revenue = document.querySelector('input[name="q3"]:checked').value;
    } else if (step === 4) {
      answers.wantsZoom = document.querySelector('input[name="q4"]:checked').value === "oui";
    } else if (step === 5) {
      answers.objection = document.querySelector('input[name="q5"]:checked').value;
    } else if (step === 6) {
      answers.email = document.getElementById("q6-email").value.trim();
    }
  }

  async function submit() {
    wizNav.classList.add("wiz-hidden");
    Object.values(stepEls).forEach(el => el.classList.add("wiz-hidden"));
    stepEls.result.classList.remove("wiz-hidden");
    document.getElementById("result-title").textContent = "Envoi en cours...";
    document.getElementById("result-text").textContent = "";

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answers),
      });
      const data = await res.json();

      const title = document.getElementById("result-title");
      const text = document.getElementById("result-text");

      if (!res.ok) {
        title.textContent = "Un souci est survenu";
        text.textContent = "Réessayez, ou écrivez-nous directement via la page Contact.";
        return;
      }

      if (data.auditType === "standard") {
        title.textContent = "Votre audit standardisé arrive !";
        text.textContent = `On vous envoie votre rapport "Fuite de Cash" par email à ${answers.email} dans les prochaines minutes.`;
      } else {
        title.textContent = "Votre vidéo personnalisée arrive sous 48h";
        text.textContent = `Un membre de notre équipe prépare une analyse vidéo sur-mesure pour ${answers.company}, envoyée à ${answers.email} sous 48h.`;
      }

      if (answers.wantsZoom) {
        text.textContent += " Nous vous enverrons aussi un lien Zoom pour la démonstration si une faille majeure est détectée.";
      }
    } catch (err) {
      document.getElementById("result-title").textContent = "Un souci est survenu";
      document.getElementById("result-text").textContent = "Réessayez, ou écrivez-nous directement via la page Contact.";
    }
  }

  btnNext.addEventListener("click", () => {
    const step = currentStepNum();
    collectStep(step);
    const seq = getSequence();
    if (pos === seq.length - 1) {
      submit();
    } else {
      pos += 1;
      render();
    }
  });

  btnBack.addEventListener("click", () => {
    if (pos > 0) { pos -= 1; render(); }
  });

  render();
});
