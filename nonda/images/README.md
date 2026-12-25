# صور دكتورة ندا 💌

ده المكان اللي بتحطي فيه صوركِ الحقيقية:

1. حطي الصور هنا بأسماء واضحة، مثلاً: `hero.jpg` و `1.jpg` و `2.jpg` ... إلخ.
2. في `index.html`:
   - **الصورة الكبيرة في الواجهة:** استبدلي الـ `div.photo-placeholder` اللي جوه `.hero-photo` بـ:
     ```html
     <img src="images/hero.jpg" alt="نونو" style="width:100%;height:100%;object-fit:cover;border-radius:8px;" />
     ```
   - **كروت البولارويد:** استبدلي كل `div.polaroid-photo` بـ:
     ```html
     <img src="images/1.jpg" alt="" style="width:100%;height:100%;object-fit:cover;" />
     ```
   (الكابشن تحت كل صورة مكتوب في `figcaption` — عدليه زي ما تحبي).

الصور الحالية placeholders أنيقة مؤقتاً لحد ما تحطي صوركِ 🌹
