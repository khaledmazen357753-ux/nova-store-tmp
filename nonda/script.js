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
  var EMOJIS_BIG = ["🌹", "❤️", "💛"];
  var EMOJIS_SMALL = ["❤️", "💛", "💖"];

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
        emoji: (small ? EMOJIS_SMALL : EMOJIS_BIG)[(Math.random() * (small ? EMOJIS_SMALL.length : EMOJIS_BIG.length)) | 0]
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
  var SVG_CHOC = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="28" y="8" width="44" height="84" rx="6" fill="#5d3018"/><rect x="34" y="14" width="14" height="16" rx="3" fill="#8a4f2a"/><rect x="52" y="14" width="14" height="16" rx="3" fill="#7c4525"/><rect x="34" y="34" width="14" height="16" rx="3" fill="#7c4525"/><rect x="52" y="34" width="14" height="16" rx="3" fill="#8a4f2a"/><path d="M28 58h44v28a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6z" fill="#e9b7c6"/><rect x="28" y="54" width="44" height="5" fill="#d98aa5"/><path d="M50 83c-6-5-10-8.4-10-12.2A5.7 5.7 0 0 1 50 67a5.7 5.7 0 0 1 10 3.8C60 74.6 56 78 50 83z" fill="#c2183f"/></svg>';
  var SVG_PEPSI = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="32" y="10" width="36" height="82" rx="7" fill="#0e63b0"/><rect x="38" y="12" width="7" height="78" fill="#ffffff" opacity="0.18"/><ellipse cx="50" cy="12" rx="17" ry="5" fill="#c9d4dd"/><ellipse cx="50" cy="11" rx="9" ry="2.6" fill="#93a5b5"/><circle cx="50" cy="48" r="14" fill="#ffffff"/><path d="M36 48a14 14 0 0 1 28 0z" fill="#e1252b"/><path d="M36 48a14 14 0 0 0 28 0z" fill="#0e63b0"/><path d="M36 46.5c4.5-3.5 9 1.5 14 0s9.5-3 14-1v4c-4.5-2-9 2.5-14 1s-9.5-3.5-14 0z" fill="#ffffff"/></svg>';
  var SVG_ICE = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 46h46L56 90a7 7 0 0 1-12 0z" fill="#dfa55e"/><path d="M36 56l24 16M64 56L40 72M44 50l10 30M56 50L46 80" stroke="#b57a35" stroke-width="2.6" stroke-linecap="round" fill="none"/><circle cx="50" cy="33" r="24" fill="#7c4a26"/><circle cx="31" cy="44" r="9" fill="#7c4a26"/><circle cx="44" cy="51" r="10" fill="#7c4a26"/><circle cx="58" cy="51" r="10" fill="#7c4a26"/><circle cx="69" cy="43" r="9" fill="#7c4a26"/><circle cx="42" cy="28" r="3" fill="#5d3517"/><circle cx="58" cy="36" r="3" fill="#5d3517"/><circle cx="50" cy="44" r="2.6" fill="#5d3517"/></svg>';
  var SVG_ROSE = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 52V92" stroke="#2e7d32" stroke-width="5" stroke-linecap="round"/><path d="M50 73c-10 2-16-2-20-10 10-1 17 2 20 10z" fill="#43a047"/><path d="M50 82c9 1 15-3 18-11-9 0-15 4-18 11z" fill="#388e3c"/><path d="M50 7c12 6 20 15 20 27 0 14-9 23-20 23S30 48 30 34c0-12 8-21 20-27z" fill="#d81f43"/><path d="M50 18c7 4 11 9 11 16 0 8-5 13-11 13s-11-5-11-13c0-7 4-12 11-16z" fill="#b51031"/><path d="M50 27c4 2 6 5 6 8 0 4-3 6-6 6s-6-2-6-6c0-3 2-6 6-8z" fill="#e5385a"/><path d="M37 25c4-6 8-9 13-11M63 25c-4-6-8-9-13-11" stroke="#8e0f2c" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  var FLOAT_ITEMS = [SVG_CHOC, SVG_PEPSI, SVG_ICE, SVG_ROSE, "❤️"];
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function startFloating() {
    if (reduceMotion) return;
    var n = window.innerWidth < 600 ? 10 : 16;
    for (var i = 0; i < n; i++) {
      var el = document.createElement("span");
      el.className = "float-icon";
      var item = FLOAT_ITEMS[(Math.random() * FLOAT_ITEMS.length) | 0];
      var size = 22 + Math.random() * 34;
      if (item.indexOf("<svg") === 0) {
        el.innerHTML = item;
        el.style.width = size + "px";
        el.style.height = size + "px";
      } else {
        el.textContent = item;
        el.style.fontSize = size + "px";
      }
      el.style.left = Math.random() * 100 + "vw";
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
