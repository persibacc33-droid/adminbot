'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_KEY);

export default function AdminDashboard() {
  const [allUserJobs, setAllUserJobs] = useState([]);
  const [pendingJobs, setPendingJobs] = useState([]);
  const [pendingWd, setPendingWd] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [totalUserBalance, setTotalUserBalance] = useState(0);
  const [totalApprovedWd, setTotalApprovedWd] = useState(0);
  // State Form
  const [form, setForm] = useState({ caption: '', quota: 10, reward: 800 });
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [searchUser, setSearchUser] = useState('');
  const [isBroadcasting, setIsBroadcasting] = useState(false);


  useEffect(() => { fetchData(); }, []);

const fetchData = async () => {
    // 1. Ambil Semua User Jobs
    const { data: uj } = await supabase.from('user_jobs')
      .select('*, users(username, id), jobs(reward, caption)')
      .order('created_at', { ascending: false });
    
    // 2. Ambil SEMUA Withdrawals (Hilangkan filter .eq agar bisa hitung yang approved)
    const { data: allWd } = await supabase.from('withdrawals')
      .select('*, users(username, payment_info)')
      .order('created_at', { ascending: false });
      
    // 3. Ambil Semua User
    const { data: u } = await supabase.from('users').select('id, balance');
    
    // Set State
    setAllUserJobs(uj || []);
    setPendingJobs((uj || []).filter(job => job.status === 'pending'));
    setUsersList(u || []);
    
    // Filter WD Pending
    setPendingWd((allWd || []).filter(w => w.status === 'pending'));

    // HITUNG TOTAL SALDO USER
    const sumBalance = (u || []).reduce((sum, user) => sum + (user.balance || 0), 0);
    setTotalUserBalance(sumBalance);

    // HITUNG TOTAL WD SUKSES
    const sumApprovedWd = (allWd || [])
      .filter(w => w.status === 'approved')
      .reduce((sum, w) => sum + (w.amount || 0), 0);
    setTotalApprovedWd(sumApprovedWd);
  };

  const sendTelegramNotification = async (userId, message) => {
    const token = process.env.NEXT_PUBLIC_BOT_TOKEN;
    try {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: userId, text: message, parse_mode: 'HTML' })
      });
    } catch (err) {
      console.error(err);
    }
  };

  // --- LOGIKA AKSI ADMIN ---
  const handleApproveJob = async (uj) => {
    const { error } = await supabase.from('user_jobs').update({ status: 'approved' }).eq('id', uj.id);
    if (!error) {
      const { data: user } = await supabase.from('users').select('balance').eq('id', uj.user_id).single();
      await supabase.from('users').update({ balance: user.balance + uj.jobs.reward }).eq('id', uj.user_id);
      await sendTelegramNotification(uj.user_id, `✅ <b>Tugas Disetujui!</b>\nRef: <code>${uj.ref_no}</code>\nReward <b>Rp ${uj.jobs.reward}</b> telah masuk ke saldo kamu.`);
      fetchData();
    }
  };

  const handleRejectJob = async (uj) => {
    const { error } = await supabase.from('user_jobs').update({ status: 'rejected' }).eq('id', uj.id);
    if (!error) {
      const { data: job } = await supabase.from('jobs').select('quota').eq('id', uj.job_id).single();
      await supabase.from('jobs').update({ quota: job.quota + 1 }).eq('id', uj.job_id);
      await sendTelegramNotification(uj.user_id, `❌ <b>Tugas Ditolak!</b>\nRef: <code>${uj.ref_no}</code>\nBukti yang kamu kirim tidak valid.`);
      fetchData();
    }
  };

  const handleApproveWd = async (wd) => {
    const { error } = await supabase.from('withdrawals').update({ status: 'approved' }).eq('id', wd.id);
    if (!error) {
      await sendTelegramNotification(wd.user_id, `💸 <b>Withdraw Berhasil!</b>\nRef: <code>${wd.ref_no}</code>\nDana <b>Rp ${wd.amount.toLocaleString('id-ID')}</b> telah dikirim.`);
      fetchData();
    }
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    await supabase.from('jobs').insert({ caption: form.caption, quota: parseInt(form.quota), reward: parseInt(form.reward) });
    setForm({ caption: '', quota: 10, reward: 800 });
    alert("Tugas berhasil dipublish!");
    fetchData();
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!broadcastMsg.trim()) return;
    if (!confirm(`Kirim broadcast ke ${usersList.length} pengguna?`)) return;

    setIsBroadcasting(true);
    let success = 0;
    
    for (const user of usersList) {
      await sendTelegramNotification(user.id, `📢 <b>PENGUMUMAN</b>\n━━━━━━━━━━━━━━━━━━━━━━\n${broadcastMsg}`);
      success++;
      // Delay 50ms untuk menghindari limit rate Telegram (Too Many Requests)
      await new Promise(res => setTimeout(res, 50)); 
    }
    
    setIsBroadcasting(false);
    setBroadcastMsg('');
    alert(`Broadcast berhasil dikirim ke ${success} pengguna!`);
  };

  // Filter Tabel Data berdasarkan username / id
  const filteredJobs = allUserJobs.filter(job => 
    (job.users?.username || '').toLowerCase().includes(searchUser.toLowerCase()) ||
    (job.user_id?.toString() || '').includes(searchUser)
  );

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12 font-sans text-slate-800">
      <div className="max-w-7xl mx-auto space-y-10">
        
        {/* HEADER STATS */}
        <div className="flex justify-between items-center bg-white p-6 rounded-3xl shadow-sm border border-slate-100 overflow-x-auto">
          <h1 className="text-2xl font-black text-indigo-600 mr-8">MISSION CONTROL</h1>
          <div className="flex gap-6 min-w-max">
            <div className="text-center">
              <p className="text-[10px] font-bold text-slate-400">TOTAL USER</p>
              <p className="font-black text-slate-700">{usersList.length}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-bold text-slate-400">TOTAL SALDO USER</p>
              <p className="font-black text-green-500">Rp {totalUserBalance.toLocaleString('id-ID')}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-bold text-slate-400">TOTAL WD (SUKSES)</p>
              <p className="font-black text-blue-500">Rp {totalApprovedWd.toLocaleString('id-ID')}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-bold text-slate-400">PENDING TASK</p>
              <p className="font-black text-orange-500">{pendingJobs.length}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-bold text-slate-400">PENDING WD</p>
              <p className="font-black text-indigo-600">{pendingWd.length}</p>
            </div>
          </div>
        </div>

        {/* SECTION: ADMIN ACTIONS (Buat Task & Broadcast) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          
          {/* Form Create Task */}
          <section className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
            <h2 className="text-lg font-bold mb-6 flex items-center gap-2 text-slate-700">📝 Buat Task Baru</h2>
            <form onSubmit={handleAddTask} className="flex flex-col gap-4">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Caption Konten</label>
                <textarea required className="w-full mt-1 p-3 bg-slate-50 rounded-xl outline-none ring-indigo-500 focus:ring-2 text-sm" rows="3" 
                  value={form.caption} onChange={e => setForm({...form, caption: e.target.value})}/>
              </div>
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Kuota User</label>
                  <input type="number" required className="w-full mt-1 p-3 bg-slate-50 rounded-xl outline-none ring-indigo-500 focus:ring-2 text-sm" 
                    value={form.quota} onChange={e => setForm({...form, quota: e.target.value})}/>
                </div>
                <div className="flex-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Reward (Rp)</label>
                  <input type="number" required className="w-full mt-1 p-3 bg-slate-50 rounded-xl outline-none ring-indigo-500 focus:ring-2 text-sm" 
                    value={form.reward} onChange={e => setForm({...form, reward: e.target.value})}/>
                </div>
              </div>
              <button type="submit" className="mt-2 w-full bg-indigo-600 text-white text-sm font-black py-4 rounded-xl hover:bg-indigo-700 transition shadow-lg shadow-indigo-100">PUBLISH MISSION</button>
            </form>
          </section>

          {/* Form Broadcast */}
          <section className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 flex flex-col">
            <h2 className="text-lg font-bold mb-6 flex items-center gap-2 text-slate-700">📢 Broadcast Pesan Bot</h2>
            <form onSubmit={handleBroadcast} className="flex flex-col gap-4 flex-1">
              <div className="flex-1 flex flex-col">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Pesan Pengumuman</label>
                <textarea required className="w-full mt-1 p-3 flex-1 bg-slate-50 rounded-xl outline-none ring-blue-500 focus:ring-2 text-sm resize-none" 
                  placeholder="Ketik pengumuman penting, promo, atau info tugas..."
                  value={broadcastMsg} onChange={e => setBroadcastMsg(e.target.value)}/>
              </div>
              <button type="submit" disabled={isBroadcasting} className={`w-full text-white text-sm font-black py-4 rounded-xl transition shadow-lg ${isBroadcasting ? 'bg-slate-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600 shadow-blue-100'}`}>
                {isBroadcasting ? 'MENGIRIM BROADCAST...' : 'KIRIM KE SEMUA USER'}
              </button>
            </form>
          </section>
        </div>

        {/* SECTION: VALIDASI MANUAL (Cards) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section className="space-y-4">
            <h2 className="text-lg font-black text-slate-700">🔍 Antrean Validasi Link ({pendingJobs.length})</h2>
            <div className="grid gap-4 max-h-[500px] overflow-y-auto pr-2">
              {pendingJobs.map(uj => (
                <div key={uj.id} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
                  <div className="flex justify-between items-center mb-3">
                    <div>
                      <p className="text-[10px] font-black text-indigo-500 uppercase">REF: {uj.ref_no}</p>
                      <p className="text-sm font-bold text-slate-700">@{uj.users.username || uj.user_id}</p>
                    </div>
                    <span className="bg-indigo-50 text-indigo-600 px-3 py-1 rounded-lg text-[10px] font-black italic">Rp {uj.jobs.reward}</span>
                  </div>
                  <a href={uj.post_link} target="_blank" rel="noreferrer" className="text-xs text-blue-500 block truncate mb-4 p-3 bg-slate-50 rounded-xl hover:bg-slate-100">🔗 {uj.post_link}</a>
                  <div className="flex gap-2">
                    <button onClick={() => handleApproveJob(uj)} className="flex-1 bg-green-500 text-white text-xs font-black py-3 rounded-xl shadow-sm">APPROVE</button>
                    <button onClick={() => handleRejectJob(uj)} className="flex-1 bg-red-50 text-red-500 text-xs font-black py-3 rounded-xl">REJECT</button>
                  </div>
                </div>
              ))}
              {pendingJobs.length === 0 && <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">Tidak ada antrean link.</div>}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-black text-slate-700">💸 Antrean Withdraw ({pendingWd.length})</h2>
            <div className="grid gap-4 max-h-[500px] overflow-y-auto pr-2">
              {pendingWd.map(wd => (
                <div key={wd.id} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase">REF: {wd.ref_no}</p>
                    <p className="text-xl font-black text-slate-800">Rp {wd.amount.toLocaleString('id-ID')}</p>
                    <p className="text-xs font-bold text-indigo-600 mt-1">{wd.users.username} • {wd.users.payment_info}</p>
                  </div>
                  <button onClick={() => handleApproveWd(wd)} className="bg-indigo-600 text-white text-[10px] font-black px-5 py-3 rounded-xl shadow-md">MARK AS PAID</button>
                </div>
              ))}
              {pendingWd.length === 0 && <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-200 text-sm font-bold text-slate-400">Tidak ada antrean withdraw.</div>}
            </div>
          </section>
        </div>

        {/* SECTION: TABEL SEMUA TUGAS (Dengan Filter) */}
        <section className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
            <h2 className="text-lg font-black text-slate-700">📋 Tabel Riwayat Semua Tugas</h2>
            <input 
              type="text" 
              placeholder="Cari Username atau ID..." 
              className="p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none ring-indigo-500 focus:ring-2 text-sm w-full md:w-64"
              value={searchUser} 
              onChange={e => setSearchUser(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-max">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase">No. Ref</th>
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase">User</th>
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase">Link Tautan</th>
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase">Reward</th>
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 text-xs font-bold text-slate-500">{job.ref_no}</td>
                    <td className="py-3 px-4 text-xs font-bold text-slate-700">{job.users?.username || job.user_id}</td>
                    <td className="py-3 px-4 text-xs">
                      <a href={job.post_link} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline max-w-[200px] block truncate">
                        {job.post_link}
                      </a>
                    </td>
                    <td className="py-3 px-4 text-xs font-bold text-indigo-600">Rp {job.jobs?.reward}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                        job.status === 'approved' ? 'bg-green-100 text-green-600' :
                        job.status === 'rejected' ? 'bg-red-100 text-red-600' :
                        'bg-orange-100 text-orange-600'
                      }`}>
                        {job.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {filteredJobs.length === 0 && (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-sm font-bold text-slate-400">
                      Tidak ada riwayat tugas yang ditemukan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

      </div>
    </div>
  );
}