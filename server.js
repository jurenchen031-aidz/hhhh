const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const DATA_FILE = path.join(__dirname, 'data.json');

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
  customTasks: [],
  shopItems: [
    { id: 's1', name: '現實兌換獎品範例（管理者可自行修改）', cost: 500 }
  ],
  submissions: [],
  logs: []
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
  data.logs.unshift({ time: time, username: username, action: action });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, uploadDir); },
  filename: function (req, file, cb) { cb(null, Date.now() + '-' + file.originalname); }
});
const upload = multer({ storage: storage });

app.use(express.json());
app.use('/uploads', express.static(uploadDir));

app.post('/api/login', function (req, res) {
  const username = req.body.username;
  const password = req.body.password;
  const data = loadData();
  const user = data.users[username];
  if (user && user.password === password) {
    if (user.role !== 'admin') {
      addLog(data, username, '登入了系統');
      saveData(data);
    }
    res.json({ success: true, username: username, role: user.role, coins: user.coins });
  } else {
    res.json({ success: false, message: '帳號或密碼錯誤！' });
  }
});

app.get('/api/state', function (req, res) {
  res.json(loadData());
});

app.post('/api/submit-task', upload.single('screenshot'), function (req, res) {
  const username = req.body.username;
  const taskTitle = req.body.taskTitle;
  const reward = req.body.reward;
  const data = loadData();
  const imageUrl = req.file ? '/uploads/' + req.file.filename : null;

  const submission = {
    id: 'sub_' + Date.now(),
    username: username,
    taskTitle: taskTitle,
    reward: Number(reward),
    imageUrl: imageUrl,
    status: 'pending',
    time: new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
  };

  data.submissions.unshift(submission);
  addLog(data, username, '提交了任務「' + taskTitle + '」等待審核');
  saveData(data);
  res.json({ success: true });
});

app.post('/api/review-task', function (req, res) {
  const subId = req.body.subId;
  const action = req.body.action;
  const data = loadData();
  const sub = data.submissions.find(function (s) { return s.id === subId; });

  if (sub && sub.status === 'pending') {
    if (action === 'approve') {
      sub.status = 'approved';
      data.users[sub.username].coins += sub.reward;
      addLog(data, '陳 (管理者)', '通過了 ' + sub.username + ' 的任務「' + sub.taskTitle + '」，發放 ' + sub.reward + ' 金幣');
    } else {
      sub.status = 'rejected';
      addLog(data, '陳 (管理者)', '退回了 ' + sub.username + ' 的任務「' + sub.taskTitle + '」');
    }
    saveData(data);
  }
  res.json({ success: true });
});

app.post('/api/redeem', function (req, res) {
  const username = req.body.username;
  const itemId = req.body.itemId;
  const data = loadData();
  const user = data.users[username];
  const item = data.shopItems.find(function (i) { return i.id === itemId; });

  if (!user || !item) return res.json({ success: false, message: '項目不存在' });
  if (user.coins < item.cost) return res.json({ success: false, message: '金幣不足！' });

  user.coins -= item.cost;
  addLog(data, username, '花費 ' + item.cost + ' 金幣兌換了「' + item.name + '」（請管理者現實中交付）');
  saveData(data);
  res.json({ success: true, coins: user.coins });
});

app.post('/api/admin/add-task', function (req, res) {
  const title = req.body.title;
  const reward = req.body.reward;
  const data = loadData();
  data.customTasks.push({ id: 'c_' + Date.now(), title: title, reward: Number(reward) });
  addLog(data, '陳 (管理者)', '新增了任務「' + title + '」(獎勵: ' + reward + ' 金幣)');
  saveData(data);
  res.json({ success: true });
});

app.post('/api/admin/add-item', function (req, res) {
  const name = req.body.name;
  const cost = req.body.cost;
  const data = loadData();
  data.shopItems.push({ id: 's_' + Date.now(), name: name, cost: Number(cost) });
  addLog(data, '陳 (管理者)', '新增了兌換商品「' + name + '」(花費: ' + cost + ' 金幣)');
  saveData(data);
  res.json({ success: true });
});

app.post('/api/admin/adjust-coins', function (req, res) {
  const targetUser = req.body.targetUser;
  const amount = req.body.amount;
  const data = loadData();
  if (data.users[targetUser]) {
    data.users[targetUser].coins += Number(amount);
    addLog(data, '陳 (管理者)', '手動調整了 ' + targetUser + ' 的金幣 (' + (amount >= 0 ? '+' : '') + amount + ')');
    saveData(data);
  }
  res.json({ success: true });
});

const htmlLines = [
  '<!DOCTYPE html>',
  '<html lang="zh-TW">',
  '<head>',
  '<meta charset="UTF-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  '<title>任務與金幣兌換系統</title>',
  '<style>',
  'body { font-family: sans-serif; background: #121212; color: #eee; max-width: 800px; margin: 0 auto; padding: 20px; }',
  '.card { background: #1e1e1e; padding: 15px; border-radius: 8px; margin-bottom: 15px; border: 1px solid #333; }',
  'input, select, button { padding: 8px 12px; margin: 5px 0; border-radius: 4px; border: 1px solid #444; background: #2a2a2a; color: #fff; }',
  'button { background: #007bff; border: none; cursor: pointer; font-weight: bold; }',
  'button:hover { background: #0056b3; }',
  '.btn-danger { background: #dc3545; }',
  '.btn-success { background: #28a745; }',
  '.badge { padding: 3px 8px; border-radius: 4px; font-size: 12px; }',
  '.pending { background: #ffc107; color: #000; }',
  '.approved { background: #28a745; }',
  '.rejected { background: #dc3545; }',
  'img.preview { max-width: 100%; max-height: 250px; display: block; margin-top: 10px; border-radius: 4px; }',
  '.hidden { display: none; }',
  '.log-item { font-size: 13px; border-bottom: 1px solid #333; padding: 5px 0; color: #bbb; }',
  '</style>',
  '</head>',
  '<body>',
  '<div id="login-view" class="card">',
  '<h2>系統登入</h2>',
  '<div><label>選擇帳號：</label><select id="username"><option value="吳">吳</option><option value="黃">黃</option><option value="陳">陳 (管理者)</option></select></div>',
  '<div><label>輸入密碼：</label><input type="password" id="password" placeholder="請輸入密碼"></div>',
  '<button onclick="login()">登入</button>',
  '<p id="login-msg" style="color: #ff6b6b;"></p>',
  '</div>',
  '<div id="user-view" class="hidden">',
  '<div class="card" style="display:flex; justify-content:space-between; align-items:center;">',
  '<div><h2 style="margin:0;">歡迎，<span id="display-user"></span></h2><p style="margin:5px 0 0 0; color:#ffd700; font-size:18px;">目前金幣：<strong id="display-coins">0</strong></p></div>',
  '<button class="btn-danger" onclick="logout()">登出</button>',
  '</div>',
  '<div class="card"><h3>📌 每日固定任務（需附截圖）</h3><div id="daily-tasks-list"></div></div>',
  '<div class="card"><h3>🎯 管理者指派任務</h3><div id="custom-tasks-list"></div></div>',
  '<div class="card"><h3>🛒 金幣兌換商城（兌換後請找陳領取）</h3><div id="shop-list"></div></div>',
  '<div class="card"><h3>📋 我的任務提交紀錄</h3><div id="my-submissions"></div></div>',
  '</div>',
  '<div id="admin-view" class="hidden">',
  '<div class="card" style="display:flex; justify-content:space-between; align-items:center;">',
  '<h2 style="margin:0;">👑 管理者後台（陳）</h2><button class="btn-danger" onclick="logout()">登出</button>',
  '</div>',
  '<div class="card"><h3>💰 玩家金幣狀態與手動調整</h3>',
  '<p>吳 的金幣：<strong id="admin-wu-coins">0</strong> ｜ 黃 的金幣：<strong id="admin-huang-coins">0</strong></p>',
  '<select id="adjust-target"><option value="吳">吳</option><option value="黃">黃</option></select>',
  '<input type="number" id="adjust-amount" placeholder="輸入增減金額 (如 100 或 -50)">',
  '<button onclick="adjustCoins()">確認調整</button></div>',
  '<div class="card"><h3>📸 待審核任務截圖</h3><div id="admin-submissions"></div></div>',
  '<div class="card"><h3>➕ 新增指派任務</h3><input type="text" id="new-task-title" placeholder="任務名稱" style="width: 60%;"><input type="number" id="new-task-reward" placeholder="獎勵金幣" style="width: 25%;"><button onclick="addTask()">發布任務</button></div>',
  '<div class="card"><h3>🎁 新增兌換商城獎品</h3><input type="text" id="new-item-name" placeholder="獎品名稱" style="width: 60%;"><input type="number" id="new-item-cost" placeholder="所需金幣" style="width: 25%;"><button onclick="addItem()">上架獎品</button></div>',
  '<div class="card"><h3>🔔 系統即時通報中心（所有動作紀錄）</h3><div id="admin-logs" style="max-height: 300px; overflow-y: auto;"></div></div>',
  '</div>',
  '<script>',
  'let currentUser = null;',
  'let currentRole = null;',
  'async function login() {',
  '  const username = document.getElementById("username").value;',
  '  const password = document.getElementById("password").value;',
  '  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: username, password: password }) });',
  '  const data = await res.json();',
  '  if (data.success) {',
  '    currentUser = data.username; currentRole = data.role;',
  '    document.getElementById("login-view").classList.add("hidden");',
  '    if (currentRole === "admin") { document.getElementById("admin-view").classList.remove("hidden"); }',
    else { document.getElementById("user-view").classList.remove("hidden"); document.getElementById("display-user").innerText = currentUser; }
    refreshData();
  } else { document.getElementById("login-msg").innerText = data.message; }
}`,
  'function logout() { location.reload(); }',
  'async function refreshData() {',
  '  const res = await fetch("/api/state");',
  '  const state = await res.json();',
  '  if (currentRole === "user") {',
  '    document.getElementById("display-coins").innerText = state.users[currentUser].coins;',
  '    document.getElementById("daily-tasks-list").innerHTML = state.dailyTasks.map(function(t) { return "<div style=\\"border-bottom:1px solid #333; padding:10px 0;\\"><strong>" + t.title + "</strong> - <span style=\\"color:#ffd700;\\">獎勵: " + t.reward + " 金幣</span><br><input type=\\"file\\" id=\\"file-" + t.id + "\\" accept=\\"image/*\\"><button onclick=\\"submitTask(\'" + t.title + "\', " + t.reward + ", \'file-" + t.id + "\')\\">上傳截圖並回報</button></div>"; }).join("");',
  '    document.getElementById("custom-tasks-list").innerHTML = state.customTasks.length === 0 ? "<p style=\\"color:#888;\\">目前沒有額外指派任務</p>" : state.customTasks.map(function(t) { return "<div style=\\"border-bottom:1px solid #333; padding:10px 0;\\"><strong>" + t.title + "</strong> - <span style=\\"color:#ffd700;\\">獎勵: " + t.reward + " 金幣</span><br><input type=\\"file\\" id=\\"file-" + t.id + "\\" accept=\\"image/*\\"><button onclick=\\"submitTask(\'" + t.title + "\', " + t.reward + ", \'file-" + t.id + "\')\\">回報完成（截圖選填）</button></div>"; }).join("");',
  '    document.getElementById("shop-list").innerHTML = state.shopItems.map(function(i) { return "<div style=\\"display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #333; padding:8px 0;\\"><span>" + i.name + " (<strong style=\\"color:#ffd700;\\">" + i.cost + " 金幣</strong>)</span><button onclick=\\"redeem(\'" + i.id + "\')\\">兌換</button></div>"; }).join("");',
  '    const mySubs = state.submissions.filter(function(s) { return s.username === currentUser; });',
  '    document.getElementById("my-submissions").innerHTML = mySubs.map(function(s) { const st = s.status === "pending" ? "審核中" : (s.status === "approved" ? "已通過" : "已退回"); return "<div style=\\"border-bottom:1px solid #333; padding:8px 0;\\">[" + s.time + "] <strong>" + s.taskTitle + "</strong> (" + s.reward + "金幣) - <span class=\\"badge " + s.status + "\\">" + st + "</span></div>"; }).join("");',
  '  } else if (currentRole === "admin") {',
  '    document.getElementById("admin-wu-coins").innerText = state.users["吳"].coins;',
  '    document.getElementById("admin-huang-coins").innerText = state.users["黃"].coins;',
  '    document.getElementById("admin-submissions").innerHTML = state.submissions.map(function(s) { const imgHtml = s.imageUrl ? "<img src=\\"" + s.imageUrl + "\\" class=\\"preview\\">" : "<p style=\\"color:#888;\\">(未附截圖)</p>"; const btnHtml = s.status === "pending" ? "<div style=\\"margin-top:10px;\\"><button class=\\"btn-success\\" onclick=\\"reviewTask(\'" + s.id + "\', \'approve\')\\">✅ 通過並發金幣</button> <button class=\\"btn-danger\\" onclick=\\"reviewTask(\'" + s.id + "\', \'reject\')\\">❌ 退回</button></div>" : ""; return "<div style=\\"border:1px solid #444; padding:10px; margin-bottom:10px; border-radius:5px;\\"><div><strong>" + s.username + "</strong> 提交了：<strong>" + s.taskTitle + "</strong> (獎勵: " + s.reward + " 金幣)</div><div style=\\"font-size:12px; color:#aaa;\\">時間：" + s.time + " ｜ 狀態：<span class=\\"badge " + s.status + "\\">" + s.status + "</span></div>" + imgHtml + btnHtml + "</div>"; }).join("");',
  '    document.getElementById("admin-logs").innerHTML = state.logs.map(function(l) { return "<div class=\\"log-item\\">[" + l.time + "] <strong>" + l.username + "</strong>：" + l.action + "</div>"; }).join("");',
  '  }',
  '}',
  'async function submitTask(taskTitle, reward, fileInputId) {',
  '  const fileInput = document.getElementById(fileInputId);',
  '  const formData = new FormData();',
  '  formData.append("username", currentUser); formData.append("taskTitle", taskTitle); formData.append("reward", reward);',
  '  if (fileInput.files && fileInput.files) { formData.append("screenshot", fileInput.files); }',
  '  await fetch("/api/submit-task", { method: "POST", body: formData });',
  '  alert("已送出回報並通報管理者！"); refreshData();',
  '}',
  'async function reviewTask(subId, action) { await fetch("/api/review-task", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subId: subId, action: action }) }); refreshData(); }',
  'async function redeem(itemId) { if (!confirm("確定要花費金幣兌換嗎？")) return; const res = await fetch("/api/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: currentUser, itemId: itemId }) }); const data = await res.json(); if (data.success) { alert("兌換成功！系統已自動通報陳，請在現實中向他領取。"); refreshData(); } else { alert(data.message); } }',
  'async function addTask() { const title = document.getElementById("new-task-title").value; const reward = document.getElementById("new-task-reward").value; if (!title || !reward) return alert("請填寫完整"); await fetch("/api/admin/add-task", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title, reward: reward }) }); document.getElementById("new-task-title").value = ""; document.getElementById("new-task-reward").value = ""; refreshData(); }',
  'async function addItem() { const name = document.getElementById("new-item-name").value; const cost = document.getElementById("new-item-cost").value; if (!name || !cost) return alert("請填寫完整"); await fetch("/api/admin/add-item", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, cost: cost }) }); document.getElementById("new-item-name").value = ""; document.getElementById("new-item-cost").value = ""; refreshData(); }',
  'async function adjustCoins() { const targetUser = document.getElementById("adjust-target").value; const amount = document.getElementById("adjust-amount").value; if (!amount) return; await fetch("/api/admin/adjust-coins", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUser: targetUser, amount: amount }) }); document.getElementById("adjust-amount").value = ""; refreshData(); }',
  '</script>',
  '</body>',
  '</html>'
];

app.get('/', function (req, res) {
  res.send(htmlLines.join('\n'));
});

app.listen(PORT, function () {
  console.log('Server running on port ' + PORT);
});
