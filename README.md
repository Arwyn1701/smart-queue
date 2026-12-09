# Smart Queue

A virtual queue for a counter. Customers scan a QR code, pick a service and get a live
place in line in their phone browser. Staff call tickets from `/staff` (PIN protected).
Plain Node.js, no dependencies.

## Run locally
    STAFF_PIN=1234 node server.js
    # customer page: http://localhost:8080/   staff page: http://localhost:8080/staff

## Deploy on Render
1. Push this folder to a GitHub repo (see the commands in the chat, or `git init`, `git add .`,
   `git commit`, `git remote add origin <repo url>`, `git push -u origin main`).
2. In Render: New > Blueprint > connect the repo. Render reads `render.yaml`.
3. Enter a `STAFF_PIN` when asked, then Apply.
4. Open `https://<your-service>.onrender.com/`, then `/staff`, sign in, and print the QR code card.

## Settings (environment variables)
- `STAFF_PIN`: required for the staff page. Without it staff access stays off.
- `DATA_FILE`: where the queue is saved. Needs a persistent disk to survive restarts.
- `PORT`: set by Render automatically.
