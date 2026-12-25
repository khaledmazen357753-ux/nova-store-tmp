/* ============================================================
   إلى دكتورة ندا 💌 — سكربت التفاعل
   ============================================================ */
(function () {
  "use strict";

  var PASSWORD = "112007"; // الرقم السري: 112007

  /* ---------- عناصر ---------- */
  var body        = document.body;
  var gate        = document.getElementById("gate");
  var gateInput   = document.getElementById("gateInput");
  var gateBtn     = document.getElementById("gateBtn");
  var gateError   = document.getElementById("gateError");
  var pinWrap     = document.getElementById("pinWrap");

  var envelopeScreen = document.getElementById("envelope");
  var envelopeBtn    = document.getElementById("envelopeBtn");

  var site = document.getElementById("site");

  var floating = document.getElementById("floating");
  var canvas   = document.getElementById("confetti");

  var proudBtn    = document.getElementById("proudBtn");
  var reasonPop   = document.getElementById("reasonPop");
  var reasonText  = document.getElementById("reasonText");
  var reasonLabel = document.getElementById("reasonLabel");
  var reasonNext  = document.getElementById("reasonNext");
  var reasonClose = document.getElementById("reasonClose");
  var reasonCount = document.getElementById("reasonCount");

  /* ============================================================
     ١) بوابة الباسورد
     ============================================================ */
  function openEnvelope() {
    gate.classList.add("hidden");
    envelopeScreen.classList.remove("hidden");
    gateInput.blur();
  }

  /* خانات القلوب: كل رقم بيملا قلب */
  function syncPinBoxes() {
    var len = gateInput.value.length;
    document.querySelectorAll(".pin-box").forEach(function (b, i) {
      b.classList.toggle("filled", i < len);
    });
  }

  gateInput.addEventListener("input", function () {
    gateInput.value = (gateInput.value || "").replace(/[^0-9]/g, "").slice(0, 6);
    pinWrap.classList.remove("error");
    syncPinBoxes();
  });

  function pinError(msg) {
    gateError.textContent = msg;
    pinWrap.classList.remove("error");
    void pinWrap.offsetWidth; // إعادة تشغيل أنيميشن الاهتزاز
    pinWrap.classList.add("error");
  }

  function tryPassword() {
    var val = (gateInput.value || "").replace(/[^0-9]/g, "");
    if (val === PASSWORD) {
      gateError.textContent = "";
      pinWrap.classList.remove("error");
      openEnvelope();
    } else if (val.length < 6) {
      pinError("كمّلي الرقم السري يا نونو 💔");
      gateInput.focus();
    } else {
      pinError("الرقم السري مش صح، حاولي تاني يا نونو 💔");
      gateInput.value = "";
      syncPinBoxes();
      gateInput.focus();
    }
  }

  gateBtn.addEventListener("click", tryPassword);
  gateInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") tryPassword();
  });

  /* ============================================================
     ٢) الظرف + الكونفيتي (قلوب وورد)
     ============================================================ */
  envelopeBtn.addEventListener("click", function () {
    envelopeBtn.classList.add("open");
    setTimeout(function () {
      burstConfetti();
      revealSite();
      envelopeScreen.classList.add("hidden");
    }, 950);
  });

  function revealSite() {
    site.classList.remove("hidden");
    body.classList.remove("locked");
    startFloating();
    observeReveals();
  }

  /* ---------- كونفيتي على شكل قلوب وورد (Canvas) ---------- */
  var ctx = canvas.getContext("2d");
  var parts = [];
  var rafId = null;
  var EMOJIS = ["❤️", "🌹", "💖", "🌸", "💕"];

  function sizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function burstConfetti(small) {
    sizeCanvas();
    canvas.classList.add("active");
    var cx = window.innerWidth / 2;
    var cy = window.innerHeight * 0.42;
    var count = small ? 45 : (window.innerWidth < 600 ? 120 : 190);
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 4 + Math.random() * 9;
      parts.push({
        x: cx + (Math.random() - 0.5) * 80,
        y: cy + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (small ? 2 : 5),
        size: small ? 12 + Math.random() * 14 : 14 + Math.random() * 22,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.3,
        life: 1,
        emoji: EMOJIS[(Math.random() * EMOJIS.length) | 0]
      });
    }
    if (!rafId) animateConfetti();
  }

  function animateConfetti() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var alive = false;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.vy += 0.13;          // جاذبية
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      p.life -= 0.0045;
      if (p.life > 0 && p.y < canvas.height + 40) alive = true;
      else continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.font = p.size + "px serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.emoji, 0, 0);
      ctx.restore();
    }
    if (alive) {
      rafId = requestAnimationFrame(animateConfetti);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.remove("active");
      parts = [];
      rafId = null;
    }
  }

  window.addEventListener("resize", function () {
    if (canvas.classList.contains("active")) sizeCanvas();
  });

  /* ============================================================
     ٣) الأيقونات العائمة في الخلفية
     ============================================================ */
  var FLOAT_EMOJIS = ["🍫", "🥤", "🍦", "🌹", "❤️"];
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function startFloating() {
    if (reduceMotion) return;
    var n = window.innerWidth < 600 ? 12 : 20;
    for (var i = 0; i < n; i++) {
      var el = document.createElement("span");
      el.className = "float-icon";
      el.textContent = FLOAT_EMOJIS[(Math.random() * FLOAT_EMOJIS.length) | 0];
      var size = 20 + Math.random() * 34;
      el.style.left = Math.random() * 100 + "vw";
      el.style.fontSize = size + "px";
      el.style.animationDuration = (14 + Math.random() * 18) + "s";
      el.style.animationDelay = (-Math.random() * 20) + "s";
      floating.appendChild(el);
    }
  }

  /* ============================================================
     ٤) ظهور الأقسام عند التمرير
     ============================================================ */
  function observeReveals() {
    var els = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach(function (e) { e.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.15 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ============================================================
     ٥) ألبوم الذكريات — إظهار الكابشن عند الضغط (موبايل)
     ============================================================ */
  document.querySelectorAll(".polaroid").forEach(function (p) {
    p.addEventListener("click", function () { p.classList.toggle("show"); });
    p.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.classList.toggle("show"); }
    });
  });

  /* ============================================================
     ٦) شاشة «فخور بيكي» — أسباب الحب
     ============================================================ */
  var REASONS = [
    "عشان ضحكتك بتنسيني أي تعب.",
    "عشان طيبة قلبك وعقلك الكبير.",
    "عشان هتبقي أشطر دكتورة في الجامعة كلها.",
    "عشان الدنيا نورت قدامي من أول يوم شوفتك فيه.",
    "عشان إنتِ طموحة وتسعي لحلمك.. وأنا فخور بيكي.",
    "عشان إنتِ أغلى حاجة عندي.. وكل حاجة عندي.",
    "عشان إنتِ أحلى حاجة في الكون كله.",
    "عشان إنتِ نونو بتاعتي وبس!"
  ];
  var reasonIndex = -1;

  function toArabicNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; });
  }

  function nextReason() {
    reasonIndex = (reasonIndex + 1) % REASONS.length;
    reasonText.textContent = REASONS[reasonIndex];
    reasonLabel.textContent = "السبب رقم " + toArabicNum(reasonIndex + 1);
    reasonCount.textContent = toArabicNum(reasonIndex + 1) + " / " + toArabicNum(REASONS.length);
    reasonPop.classList.remove("hidden");
    // كونفيتي خفيف كل ما تضغطي
    if (!reduceMotion) burstConfetti(true);
  }

  proudBtn.addEventListener("click", function () {
    reasonIndex = -1;
    nextReason();
  });
  reasonNext.addEventListener("click", nextReason);
  reasonClose.addEventListener("click", function () { reasonPop.classList.add("hidden"); });
  reasonPop.addEventListener("click", function (e) {
    if (e.target === reasonPop) reasonPop.classList.add("hidden");
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !reasonPop.classList.contains("hidden")) {
      reasonPop.classList.add("hidden");
    }
  });

  /* ---------- تركيز أولي ---------- */
  gateInput.focus();
})();
