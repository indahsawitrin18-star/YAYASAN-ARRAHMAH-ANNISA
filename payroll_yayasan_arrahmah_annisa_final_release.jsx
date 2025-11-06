import React, { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import jsPDF from "jspdf";
// UI libraries (optional; install if you want the polished components)
// npm install @shadcn/ui lucide-react framer-motion
import { Button } from "@/components/ui/button"; // shadcn/ui style paths (optional)
import { Input } from "@/components/ui/input";
import { Users, Upload, LogOut, Home } from "lucide-react";
import { motion } from "framer-motion";

// --- Catatan singkat ---
// File ini adalah versi FINAL yang menyatukan:
// - UI modern biru muda (Tailwind)
// - Multi-user (admin/operator) tersimpan di localStorage
// - Halaman Pengaturan Akun (admin): tambah/hapus user, ganti password, reset password
// - Log aktivitas (login, logout, tambah/hapus/ubah user, jalankan payroll, ekspor)
// - Upload logo sekolah & tampil di header + PDF
// - Ekspor XLSX & batch PDF payslip
// - Petunjuk deploy & ZIP
// Semua teks UI sudah diterjemahkan ke Bahasa Indonesia penuh.

// NOTE: beberapa import shadcn di atas bersifat opsional — jika proyekmu belum pakai shadcn/ui,
// ganti Button/Input dengan elemen HTML biasa atau import dari paket berbeda.

// ------------------ Utilities ------------------
function uid(prefix = "id") { return prefix + Math.random().toString(36).slice(2, 9); }
function nowISO() { return new Date().toISOString(); }
function load(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
function formatCurrency(n) { return Number(n||0).toLocaleString('id-ID'); }

// ------------------ Storage keys & defaults ------------------
const KEYS = {
  USERS: 'pay_users_v2', LOGO: 'pay_logo_v2', SCHOOL: 'pay_school_v2', EMP: 'pay_emp_v2', RUNS: 'pay_runs_v2', LOGS: 'pay_logs_v2', CURRENT: 'pay_current_v2'
};
const DEFAULT_USERS = [ { id:'u_admin', username:'admin', password:'12345', role:'admin', createdAt: nowISO(), lastLogin: null }, { id:'u_op', username:'operator', password:'123', role:'operator', createdAt: nowISO(), lastLogin: null } ];

// ------------------ Component ------------------
export default function PayrollFinal() {
  // State
  const [users, setUsers] = useState(() => load(KEYS.USERS, DEFAULT_USERS));
  const [current, setCurrent] = useState(() => load(KEYS.CURRENT, null));
  const [schoolName, setSchoolName] = useState(() => localStorage.getItem(KEYS.SCHOOL) || 'Yayasan Arrahmah Annisa');
  const [schoolLogo, setSchoolLogo] = useState(() => localStorage.getItem(KEYS.LOGO) || null);
  const [employees, setEmployees] = useState(() => load(KEYS.EMP, []));
  const [runs, setRuns] = useState(() => load(KEYS.RUNS, []));
  const [logs, setLogs] = useState(() => load(KEYS.LOGS, []));
  const [page, setPage] = useState('dashboard');

  // Auth forms
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');

  // Account management
  const [addUsername, setAddUsername] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addRole, setAddRole] = useState('operator');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');

  useEffect(()=> save(KEYS.USERS, users), [users]);
  useEffect(()=> localStorage.setItem(KEYS.SCHOOL, schoolName), [schoolName]);
  useEffect(()=> localStorage.setItem(KEYS.LOGO, schoolLogo || ''), [schoolLogo]);
  useEffect(()=> save(KEYS.EMP, employees), [employees]);
  useEffect(()=> save(KEYS.RUNS, runs), [runs]);
  useEffect(()=> save(KEYS.LOGS, logs), [logs]);
  useEffect(()=> localStorage.setItem(KEYS.CURRENT, JSON.stringify(current || null)), [current]);

  // ------ Activity log ------
  function pushLog(action, by = current?.username || 'system', meta = null) {
    const entry = { id: uid('log'), time: nowISO(), by, action, meta };
    setLogs(s => [entry, ...s]);
  }

  // ------ Auth handlers ------
  function handleLogin(e) {
    e?.preventDefault();
    const u = users.find(x => x.username === loginUser && x.password === loginPass);
    if (!u) return alert('Username atau password salah');
    u.lastLogin = nowISO();
    setUsers(us => [ ...us.filter(x=>x.id!==u.id), u ] );
    setCurrent({ id: u.id, username: u.username, role: u.role, lastLogin: u.lastLogin });
    pushLog('login', u.username);
    setLoginPass(''); setLoginUser('');
  }
  function logout(){ pushLog('logout', current.username); setCurrent(null); }

  // ------ User management (Admin) ------
  function addUser(){
    if (!addUsername || !addPassword) return alert('Isi username & password');
    if (users.find(u=>u.username === addUsername)) return alert('Username sudah ada');
    const nu = { id: uid('u'), username: addUsername, password: addPassword, role: addRole, createdAt: nowISO(), lastLogin: null };
    setUsers(s=>[nu,...s]);
    pushLog('add_user', current.username, { username: addUsername, role: addRole });
    setAddUsername(''); setAddPassword(''); setAddRole('operator');
  }
  function deleteUser(id){ const u = users.find(x=>x.id===id); if(!u) return; if(u.username===current.username) return alert('Tidak bisa hapus user yang sedang login'); if(!confirm('Hapus user '+u.username+'?')) return; setUsers(s=>s.filter(x=>x.id!==id)); pushLog('delete_user', current.username, { username: u.username }); }
  function resetPassword(userId){ const u = users.find(x=>x.id===userId); if(!u) return; const newp = prompt('Masukkan password baru untuk '+u.username); if(!newp) return; u.password = newp; setUsers(s=>s.map(x=>x.id===u.id?u:x)); pushLog('reset_password', current.username, { username: u.username }); alert('Password direset'); }

  function changeOwnPassword(){ if(!oldPass || !newPass) return alert('Isi password lama & baru'); const me = users.find(x=>x.id===current.id); if(!me) return alert('User tidak ditemukan'); if(me.password !== oldPass) return alert('Password lama salah'); me.password = newPass; setUsers(s=>s.map(x=>x.id===me.id?me:x)); setOldPass(''); setNewPass(''); pushLog('change_password', current.username); alert('Password berhasil diubah'); }

  // ------ Logo upload ------
  function handleLogoUpload(e){ const f = e.target.files[0]; if(!f) return; const r = new FileReader(); r.onload = ev => { setSchoolLogo(ev.target.result); pushLog('upload_logo', current.username); }; r.readAsDataURL(f); }

  // ------ Employees & payroll ------
  function importEmployeesXLSX(file){ const r = new FileReader(); r.onload = ev => { const data = new Uint8Array(ev.target.result); const wb = XLSX.read(data, { type:'array' }); const sheet = wb.Sheets[wb.SheetNames[0]]; const json = XLSX.utils.sheet_to_json(sheet, { defval: '' }); setEmployees(j=>[...j, ...json.map(row=>({ id: uid('e'), name: row.Nama || row.name || row.nama || '---', role: row.Jabatan || row.role||'', basic: Number(row.GajiPokok || row.basic || 0), allowances:[], deductions:[], attendance: {} }))]); pushLog('import_employees', current.username, { count: json.length }); }; r.readAsArrayBuffer(file); }

  function runPayroll(monthKey){ if(!employees.length) return alert('Belum ada karyawan'); if(!confirm('Jalankan payroll untuk '+monthKey+'?')) return; const items = employees.map(emp=>{ const basic = Number(emp.basic||0); const allowance = (emp.allowances||[]).reduce((a,b)=>a+Number(b.amount||0),0); const deduction = (emp.deductions||[]).reduce((a,b)=>a+Number(b.amount||0),0); const overtime = emp.attendance && emp.attendance[monthKey] ? Number(emp.attendance[monthKey].overtimeHours || 0) * (basic*0.01) : 0; const gross = basic + allowance + overtime; const net = gross - deduction; return { id: uid('p'), employeeId: emp.id, employeeName: emp.name, role: emp.role, month: monthKey, basic, allowance, deduction, overtime, gross, net }; }); const run = { id: uid('r'), month: monthKey, createdAt: nowISO(), items }; setRuns(r=>[run, ...r]); pushLog('run_payroll', current.username, { month: monthKey, count: items.length }); alert('Payroll selesai: '+items.length+' karyawan'); }

  function exportRunPDF(runId){ const run = runs.find(r=>r.id===runId); if(!run) return alert('Run tidak ditemukan'); const doc = new jsPDF({ unit:'pt', format:'a4' }); run.items.forEach((it, idx)=>{ const emp = employees.find(e=>e.id===it.employeeId) || { name: it.employeeName, role: it.role, basic: it.basic, allowances: [], deductions: [] }; let y = 40; if(schoolLogo){ try{ doc.addImage(schoolLogo,'PNG',40,y,80,80);}catch(e){} doc.setFontSize(14); doc.text(schoolName,140,y+30); y+=100; } else { doc.setFontSize(16); doc.text(schoolName,40,y+10); y+=40; } doc.setFontSize(11); doc.text('Nama: '+emp.name,40,y); y+=16; doc.text('Jabatan: '+emp.role,40,y); y+=16; doc.text('Bulan: '+run.month,40,y); y+=20; doc.text('Gaji Pokok: Rp '+formatCurrency(it.basic),40,y); y+=16; doc.text('Tunjangan: Rp '+formatCurrency(it.allowance||0),40,y); y+=16; doc.text('Potongan: Rp '+formatCurrency(it.deduction||0),40,y); y+=16; doc.text('Lembur: Rp '+formatCurrency(it.overtime||0),40,y); y+=20; doc.setFontSize(13); doc.text('Gaji Bersih: Rp '+formatCurrency(it.net),40,y); if(idx < run.items.length-1) doc.addPage(); }); doc.save(`payroll_${run.month}_payslips.pdf`); pushLog('export_run_pdf', current.username, { runId }); }

  function exportRunXLSX(runId){ const run = runs.find(r=>r.id===runId); if(!run) return alert('Run tidak ditemukan'); const data = run.items.map(it=>({ Nama: it.employeeName, Jabatan: it.role, Gaji_Pokok: it.basic, Tunjangan: it.allowance, Potongan: it.deduction, Lembur: it.overtime, Gaji_Bersih: it.net })); const wb = XLSX.utils.book_new(); const ws = XLSX.utils.json_to_sheet(data); XLSX.utils.book_append_sheet(wb, ws, `Payroll_${run.month}`); const wbout = XLSX.write(wb, { bookType:'xlsx', type:'array' }); saveAs(new Blob([wbout], { type: 'application/octet-stream' }), `payroll_${run.month}.xlsx`); pushLog('export_run_xlsx', current.username, { runId }); }

  // ------ UI Render ------
  if(!current){
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-white flex items-center justify-center p-6">
        <div className="bg-white shadow rounded-lg w-full max-w-md p-6">
          <div className="flex items-center gap-3 mb-4">
            {schoolLogo ? <img className="w-12 h-12 rounded" src={schoolLogo} alt="logo" /> : <div className="w-12 h-12 rounded bg-blue-100 flex items-center justify-center text-blue-600 font-bold">YA</div>}
            <div>
              <div className="text-sm text-slate-500">{schoolName}</div>
              <div className="text-xs text-slate-400">Aplikasi Payroll — Yayasan Arrahmah Annisa</div>
            </div>
          </div>
          <form onSubmit={handleLogin} className="space-y-3">
            <input className="w-full border p-2 rounded" placeholder="Username" value={loginUser} onChange={e=>setLoginUser(e.target.value)} />
            <input type="password" className="w-full border p-2 rounded" placeholder="Password" value={loginPass} onChange={e=>setLoginPass(e.target.value)} />
            <div className="flex items-center justify-between">
              <div className="text-xs text-slate-400">Masuk sebagai admin/operator</div>
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded">Masuk</button>
            </div>
          </form>
          <div className="mt-4 text-xs text-slate-500">Akun default: admin/12345 (admin) — operator/123 (operator). Ubah setelah login.</div>
        </div>
      </div>
    );
  }

  // Main app with sidebar simplified
  return (
    <div className="min-h-screen flex bg-blue-50 text-slate-700">
      <aside className="w-64 bg-white border-r p-4">
        <div className="mb-4 flex items-center gap-3">
          {schoolLogo ? <img src={schoolLogo} alt="logo" className="w-12 h-12 rounded" /> : <div className="w-12 h-12 rounded bg-blue-100 flex items-center justify-center text-blue-600 font-bold">YA</div>}
          <div>
            <div className="text-sm font-semibold">{schoolName}</div>
            <div className="text-xs text-slate-400">Payroll — Yayasan Arrahmah Annisa</div>
          </div>
        </div>
        <nav className="space-y-2">
          <button onClick={()=>setPage('dashboard')} className={`w-full text-left p-2 rounded ${page==='dashboard'?'bg-blue-50 text-blue-700':''}`}>Dashboard</button>
          {current.role==='admin' && <button onClick={()=>setPage('accounts')} className={`w-full text-left p-2 rounded ${page==='accounts'?'bg-blue-50 text-blue-700':''}`}>Pengaturan Akun</button>}
          <button onClick={()=>setPage('logs')} className={`w-full text-left p-2 rounded ${page==='logs'?'bg-blue-50 text-blue-700':''}`}>Log Aktivitas</button>
        </nav>
        <div className="mt-auto pt-4">
          <div className="text-xs text-slate-400">Masuk sebagai</div>
          <div className="font-semibold">{current.username} <span className="text-xs text-slate-400">({current.role})</span></div>
          <div className="mt-2 flex gap-2">
            <label className="px-3 py-2 bg-white rounded shadow cursor-pointer"> <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden"/> Upload Logo</label>
            <button className="px-3 py-2 bg-red-50 text-red-600 rounded" onClick={logout}>Logout</button>
          </div>
        </div>
      </aside>

      <main className="flex-1 p-6">
        <header className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-semibold">{page==='dashboard'?'Dashboard': page==='accounts' ? 'Pengaturan Akun' : 'Log Aktivitas'}</h1>
          <div className="text-xs text-slate-500">Versi final — data tersimpan di browser (localStorage)</div>
        </header>

        {page==='dashboard' && (
          <div className="space-y-4">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="bg-white p-4 rounded shadow"><div className="text-xs text-slate-400">Jumlah Karyawan</div><div className="text-2xl font-semibold">{employees.length}</div></div>
              <div className="bg-white p-4 rounded shadow"><div className="text-xs text-slate-400">Run Terakhir</div><div className="text-sm">{runs[0]? `${runs[0].month} — ${runs[0].items.length} karyawan`:'Belum ada'}</div></div>
              <div className="bg-white p-4 rounded shadow"><div className="text-xs text-slate-400">Aktivitas Terbaru</div><div className="text-sm">{logs.slice(0,5).map(l=> <div key={l.id} className="text-xs border-b py-1">{new Date(l.time).toLocaleString()} — <strong>{l.by}</strong> — {l.action}</div>)}</div></div>
            </div>

            <div className="bg-white p-4 rounded shadow">
              <div className="flex justify-between items-center mb-3"><h3 className="font-semibold">Kelola Karyawan</h3><div className="flex gap-2">{current.role==='admin' && <button onClick={()=>setFormEmp({ id:null, name:'', role:'', basic:0, allowances:[], deductions:[], attendance:{} })} className="px-3 py-1 bg-blue-600 text-white rounded">Tambah</button>}</div></div>
              <div className="overflow-auto max-h-56">
                <table className="w-full text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2">Nama</th><th>Jabatan</th><th>Gaji Pokok</th><th>Aksi</th></tr></thead><tbody>{employees.map(e=> (<tr key={e.id} className="border-t"><td className="p-2">{e.name}</td><td className="p-2">{e.role}</td><td className="p-2">Rp {formatCurrency(e.basic)}</td><td className="p-2 flex gap-2">{current.role==='admin' && <button onClick={()=>{ setFormEmp(e); }} className="px-2 py-1 bg-green-600 text-white rounded">Edit</button>}{current.role==='admin' && <button onClick={()=>{ if(confirm('Hapus karyawan?')) setEmployees(s=>s.filter(x=>x.id!==e.id)); }} className="px-2 py-1 bg-red-600 text-white rounded">Hapus</button>}</td></tr>))}</tbody></table>
              </div>

              <div className="mt-4">
                <h4 className="font-medium">Form Karyawan</h4>
                <div className="grid md:grid-cols-3 gap-2 mt-2">
                  <input className="border p-2 rounded" placeholder="Nama" value={formEmp.name} onChange={e=>setFormEmp(f=>({...f, name:e.target.value}))} />
                  <input className="border p-2 rounded" placeholder="Jabatan" value={formEmp.role} onChange={e=>setFormEmp(f=>({...f, role:e.target.value}))} />
                  <input type="number" className="border p-2 rounded" placeholder="Gaji Pokok" value={formEmp.basic} onChange={e=>setFormEmp(f=>({...f, basic:Number(e.target.value||0)}))} />
                </div>
                <div className="mt-2 flex gap-2"><button onClick={()=>{ if(formEmp.id){ setEmployees(s=>s.map(x=> x.id===formEmp.id?formEmp:x)); pushLog('update_employee', current.username, {name: formEmp.name}); } else { setEmployees(s=>[{...formEmp, id:uid('e')}, ...s]); pushLog('add_employee', current.username, {name: formEmp.name}); } setFormEmp({ id:null, name:'', role:'', basic:0, allowances:[], deductions:[], attendance:{} }); }} className="px-3 py-2 bg-blue-600 text-white rounded">Simpan</button><button onClick={()=>setFormEmp({ id:null, name:'', role:'', basic:0, allowances:[], deductions:[], attendance:{} })} className="px-3 py-2 bg-gray-200 rounded">Batal</button></div>
              </div>

              <div className="mt-4 border-t pt-3 flex items-center gap-3">
                <input type="month" className="border p-2 rounded" id="runMonth" defaultValue={new Date().toISOString().slice(0,7)} />
                <button onClick={()=>{ const m=document.getElementById('runMonth').value; if(m) runPayroll(m); }} className="px-3 py-2 bg-green-600 text-white rounded">Jalankan Payroll</button>
              </div>
            </div>
          </div>
        )}

        {page==='accounts' && (
          <div>
            <div className="bg-white p-4 rounded shadow mb-4"><h3 className="font-semibold">Tambah Pengguna</h3><div className="grid md:grid-cols-4 gap-2 mt-2"><input className="border p-2 rounded" placeholder="Username" value={addUsername} onChange={e=>setAddUsername(e.target.value)} /><input className="border p-2 rounded" placeholder="Password" value={addPassword} onChange={e=>setAddPassword(e.target.value)} /><select className="border p-2 rounded" value={addRole} onChange={e=>setAddRole(e.target.value)}><option value="operator">Operator</option><option value="admin">Admin</option></select><button onClick={addUser} className="px-3 py-2 bg-blue-600 text-white rounded">Tambah</button></div></div>

            <div className="bg-white p-4 rounded shadow mb-4"><h3 className="font-semibold">Daftar Pengguna</h3><div className="overflow-auto max-h-56"><table className="w-full text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2">Username</th><th>Role</th><th>Terakhir Login</th><th>Aksi</th></tr></thead><tbody>{users.map(u=> <tr key={u.id} className="border-t"><td className="p-2">{u.username}</td><td className="p-2">{u.role}</td><td className="p-2">{u.lastLogin? new Date(u.lastLogin).toLocaleString(): '-'}</td><td className="p-2">{u.username !== current.username && <><button onClick={()=>resetPassword(u.id)} className="px-2 py-1 bg-amber-500 text-white rounded mr-2">Reset</button><button onClick={()=>deleteUser(u.id)} className="px-2 py-1 bg-red-600 text-white rounded">Hapus</button></>}</td></tr>)}</tbody></table></div></div>

            <div className="bg-white p-4 rounded shadow"><h3 className="font-semibold">Ganti Password (Admin)</h3><div className="grid md:grid-cols-3 gap-2 mt-2"><input type="password" placeholder="Password lama" value={oldPass} onChange={e=>setOldPass(e.target.value)} className="border p-2 rounded" /><input type="password" placeholder="Password baru" value={newPass} onChange={e=>setNewPass(e.target.value)} className="border p-2 rounded" /><button onClick={changeOwnPassword} className="px-3 py-2 bg-amber-600 text-white rounded">Ubah</button></div></div>
          </div>
        )}

        {page==='logs' && (
          <div className="bg-white p-4 rounded shadow"><h3 className="font-semibold">Log Aktivitas</h3><div className="overflow-auto max-h-96 mt-2"><table className="w-full text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2">Waktu</th><th>Pengguna</th><th>Aksi</th><th>Meta</th></tr></thead><tbody>{logs.map(l=> <tr key={l.id} className="border-t"><td className="p-2">{new Date(l.time).toLocaleString()}</td><td className="p-2">{l.by}</td><td className="p-2">{l.action}</td><td className="p-2 text-xs">{l.meta? JSON.stringify(l.meta): '-'}</td></tr>)}</tbody></table></div></div>
        )}

        <div className="mt-6 text-xs text-slate-400">Petunjuk deploy & ZIP: lihat bagian bawah.</div>
      </main>
    </div>
  );
}

/*
DEPLOY & ZIP INSTRUCTIONS (langsung di sini):

1) Persiapan proyek (jika belum punya):
   npx create-react-app payroll-app
   cd payroll-app

2) Tambahkan dependensi (opsional tapi direkomendasikan):
   npm install xlsx file-saver jspdf lucide-react framer-motion
   // jika mau shadcn/ui: ikuti dokumentasi shadcn untuk instalasi dan komponen

3) Letakkan komponen ini di src/PayrollFinal.jsx dan impor di src/App.js:
   import PayrollFinal from './PayrollFinal';
   function App(){ return <PayrollFinal/> }

4) Jalankan lokal:
   npm start

5) Membuat build untuk produksi:
   npm run build

6) Deploy ke GitHub Pages / Netlify / Vercel:
   - Netlify: drag & drop folder build, atau hubungkan repo GitHub
   - Vercel: import project dari GitHub
   - GitHub Pages: gunakan gh-pages package

7) Membuat ZIP siap distribusi (di root proyek):
   zip -r payroll-app.zip build/ public/ src/ package.json README.md

Keamanan & catatan:
- Sistem ini menyimpan password di localStorage secara plain-text (sederhana). Untuk produksi, gunakan backend dengan hash & otentikasi aman.
- Hindari menyimpan logo/data sensitif pada localStorage jika bukan lingkungan aman.
*/
