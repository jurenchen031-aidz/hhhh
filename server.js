const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// 建立上傳圖片與資料夾
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const DATA_FILE = path.join(__dirname, 'data.json');

// 初始化預設資料
const defaultData = {
  users: {
    '吳': { password: 'FFFFFF', role: 'user', coins: 0 },
    '黃': { password: 'TTTTT', role: 'user', coins: 0 },
    '陳': { password: 'K7!mQ2#vL9@x', role: 'admin', coins: 0 }
  },
  dailyTasks: [
    { id: 'd1', title: '每日任務：機密航天殺5人（需附截圖）', reward: 200 },
    { id: 'd2', title: '每日任務：絕密殺3個人（需附截圖）', reward: 500 }
  ],
  customTasks: [], // 管理者自訂任務
  shopItems: [
    { id: 's1', name: '現實兌換獎品範例（管理者可自行修改）', cost: 500 }
  ],
  submissions: [], // 任務提交與審核紀錄
  logs: [] // 所有的操作通報紀錄
};

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(defaultData, null, 2));
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function addLog(data, username, action) {
  const time = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
  data.logs.unshift({ time, username, action });
}

// 設定圖片上傳
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

app.use(express.json());
app.use('/uploads', express.static(uploadDir));

// API: 登入驗證
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const data = loadData();
  const user = data.users[username];
  if (user && user.password === password) {
    if (user.role !== 'admin') {
      addLog(data, username, '登入了系統');
      saveData(data);
    }
    res.json({ success: true, username, role: user.role, coins: user.coins });
  } else {
    res.json({ success: false, message: '帳號或密碼錯誤！' });
  }
});

// API: 取得所有狀態
app.get('/api/state', (req, res) => {
  res.json(loadData());
});

// API: 提交任務（含截圖）
app.post('/api/submit-task', upload.single('screenshot'), (req, res) => {
  const { username, taskTitle, reward } = req.body;
  const data = loadData();
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

  const submission = {
    id: 'sub_' + Date.now(),
    username,
    taskTitle,
    reward: Number(reward),
    imageUrl,
    status: 'pending', // pending, approved, rejected
    time: new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
  };

  data.submissions.unshift(submission);
  addLog(data, username, `提交了任務「${taskTitle}」等待審核`);
  saveData(data);
  res.json({ success: true });
});

// API: 管理者審核任務
app.post('/api/review-task', (req, res) => {
  const { subId, action } = req.body; // action: 'approve' or 'reject'
  const data = loadData();
  const sub = data.submissions.find(s => s.id === subId);

  if (sub && sub.status === 'pending') {
    if (action === 'approve') {
      sub.status = 'approved';
      data.users[sub.username].coins += sub.reward;
      addLog(data, '陳 (管理者)', `通過了 ${sub.username} 的任務「${sub.taskTitle}」，發放 ${sub.reward} 金幣`);
    } else {
      sub.status = 'rejected';
      addLog(data, '陳 (管理者)', `退回了 ${sub.username} 的任務「${sub.taskTitle}」`);
    }
    saveData(data);
  }
  res.json({ success: true });
});

// API: 兌換商城物品
app.post('/api/redeem', (req, res) => {
  const { username, itemId } = req.body;
  const data = loadData();
  const user = data.users[username];
  const item = data.shopItems.find(i => i.id === itemId);

  if (!user || !item) return res.json({ success: false, message: '項目不存在' });
  if (user.coins < item.cost) return res.json({ success: false, message: '金幣不足！' });

  user.coins -= item.cost;
  addLog(data, username, `花費 ${item.cost} 金幣兌換了「${item.name}」（請管理者現實中交付）`);
  saveData(data);
  res.json({ success: true, coins: user.coins });
});

// API: 管理者新增任務
app.post('/api/admin/add-task', (req, res) => {
  const { title, reward } = req.body;
  const data = loadData();
  data.customTasks.push({ id: 'c_' + Date.now(), title, reward: Number(reward) });
  addLog(data, '陳 (管理者)', `新增了任務「${title}」(獎勵: ${reward} 金幣)`);
  saveData(data);
  res.json({ success: true });
});

// API: 管理者新增商品
app.post('/api/admin/add-item', (req, res) => {
  const { name, cost } = req.body;
  const data = loadData();
  data.shopItems.push({ id: 's_' + Date.now(), name, cost: Number(cost) });
  addLog(data, '陳 (管理者)', `新增了兌換商品「${name}」(花費: ${cost} 金幣)`);
  saveData(data);
  res.json({ success: true });
});

// API: 管理者手動調整金幣
app.post('/api/admin/adjust-coins', (req, res) => {
  const { targetUser, amount } = req.body;
  const data = loadData();
  if (data.users[targetUser]) {
    data.users[targetUser].coins += Number(amount);
    addLog(data, '陳 (管理者)', `手動調整了 ${targetUser} 的金幣 (${amount >= 0 ? '+' : ''}${amount})`);
    saveData(data);
  }
  res.json({ success: true });
});

// 前端網頁介面
app.get('/', (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>任務與金幣兌換系統</title>
  <style>
    body { font-family: sans-serif; background: #121212; color: #eee; max-width: 800px; margin: 0 auto; padding: 20px; }
    .card { background: #1e1e1e; padding: 15px; border-radius: 8px; margin-bottom: 15px; border: 1px solid #333; }
    input, select, button { padding: 8px 12px; margin: 5px 0; border-radius: 4px; border: 1px solid #444; background: #2a2a2a; color: #fff; }
    button { background: #007bff; border: none; cursor: pointer; font-weight: bold; }
    button:hover { background: #0056b3; }
    .btn-danger { background: #dc3545; }
    .btn-success { background: #28a745; }
    .badge { padding: 3px 8px; border-radius: 4px; font-size: 12px; }
    .pending { background: #ffc107; color: #000; }
    .approved { background: #28a745; }
    .rejected { background: #dc3545; }
    img.preview { max-width: 100%; max-height: 250px; display: block; margin-top: 10px; border-radius: 4px; }
    .hidden { display: none; }
    .log-item { font-size: 13px; border-bottom: 1px solid #333; padding: 5px 0; color: #bbb; }
  </style>
</head>
<body>

  <!-- 登入畫面 -->
  <div id="login-view" class="card">
    <h2>系統登入</h2>
    <div>
      <label>選擇帳號：</label>
      <select id="username">
        <option value="吳">吳</option>
        <option value="黃">黃</option>
        <option value="陳">陳 (管理者)</option>
      </select>
    </div>
    <div>
      <label>輸入密碼：</label>
      <input type="password" id="password" placeholder="請輸入密碼">
    </div>
    <button onclick="login()">登入</button>
    <p id="login-msg" style="color: #ff6b6b;"></p>
  </div>

  <!-- 玩家主畫面 (吳、黃) -->
  <div id="user-view" class="hidden">
    <div class="card" style="display:flex; justify-content:space-between; align-items:center;">
      <div>
        <h2 style="margin:0;">歡迎，<span id="display-user"></span></h2>
        <p style="margin:5px 0 0 0; color:#ffd700; font-size:18px;">目前金幣：<strong id="display-coins">0</strong></p>
      </div>
      <button class="btn-danger" onclick="logout()">登出</button>
    </div>

    <div class="card">
      <h3>📌 每日固定任務（需附截圖）</h3>
      <div id="daily-tasks-list"></div>
    </div>

    <div class="card">
      <h3>🎯 管理者指派任務</h3>
      <div id="custom-tasks-list"></div>
    </div>

    <div class="card">
      <h3>🛒 金幣兌換商城（兌換後請找陳領取）</h3>
      <div id="shop-list"></div>
    </div>

    <div class="card">
      <h3>📋 我的任務提交紀錄</h3>
      <div id="my-submissions"></div>
    </div>
  </div>

  <!-- 管理者主畫面 (陳) -->
  <div id="admin-view" class="hidden">
    <div class="card" style="display:flex; justify-content:space-between; align-items:center;">
      <h2 style="margin:0;">👑 管理者後台（陳）</h2>
      <button class="btn-danger" onclick="logout()">登出</button>
    </div>

    <div class="card">
      <h3>💰 玩家金幣狀態與手動調整</h3>
      <p>吳 的金幣：<strong id="admin-wu-coins">0</strong> ｜ 黃 的金幣：<strong id="admin-huang-coins">0</strong></p>
      <select id="adjust-target">
        <option value="吳">吳</option>
        <option value="黃">黃</option>
      </select>
      <input type="number" id="adjust-amount" placeholder="輸入增減金額 (如 100 或 -50)">
      <button onclick="adjustCoins()">確認調整</button>
    </div>

    <div class="card">
      <h3>📸 待審核任務截圖</h3>
      <div id="admin-submissions"></div>
    </div>

    <div class="card">
      <h3>➕ 新增指派任務</h3>
      <input type="text" id="new-task-title" placeholder="任務名稱 (例如：幫我買飲料)" style="width: 60%;">
      <input type="number" id="new-task-reward" placeholder="獎勵金幣" style="width: 25%;">
      <button onclick="addTask()">發布任務</button>
    </div>

    <div class="card">
      <h3>🎁 新增兌換商城獎品</h3>
      <input type="text" id="new-item-name" placeholder="獎品名稱 (例如：抵消一次跑腿)" style="width: 60%;">
      <input type="number" id="new-item-cost" placeholder="所需金幣" style="width: 25%;">
      <button onclick="addItem()">上架獎品</button>
    </div>

    <div class="card">
      <h3>🔔 系統即時通報中心（所有動作紀錄）</h3>
      <div id="admin-logs" style="max-height: 300px; overflow-y: auto;"></div>
    </div>
  </div>

<script>
  let currentUser = null;
  let currentRole = null;

  async function login() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.success) {
      currentUser = data.username;
      currentRole = data.role;
      document.getElementById('login-view').classList.add('hidden');
      if (currentRole === 'admin') {
        document.getElementById('admin-view').classList.remove('hidden');
      } else {
