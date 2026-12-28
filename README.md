# אצבעון

משחק מסיבה לאצבע אחת, 2 עד 4 שחקנים, כל אחד מהטלפון שלו.

- הרצה במחשב: `npm install`, אחר כך `npm run build`, אחר כך `npm start`, ונכנסים ל־http://localhost:3000
- בדיקות: `npm test` (שניות), `npm run test:net` (כ־3 דקות, חיבורים אמיתיים עם השהיה)
- העלאה ל־Render (Web Service): Build Command הוא `npm ci --include=dev && npm run build`, Start Command הוא `npm start`.

משחק חדש הוא קובץ אחד בתיקייה `games`, באותו מבנה כמו `06-sumo.ts`, ושורה אחת ב־`games/index.ts`.
הבדיקות עוברות לבד על כל משחק שנמצא ברשימה.
