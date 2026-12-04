'use strict';
'require baseclass';
'require rpc';

var get = rpc.declare({ object: 'f50.iot', method: 'get', params: ['slot'], expect: { '': {} } });
var sync = rpc.declare({ object: 'f50.iot', method: 'sync', params: ['slot'], expect: { '': {} } });
var configure = rpc.declare({ object: 'f50.iot', method: 'configure', params: ['slot', 'interval_seconds'], expect: { '': {} } });
var errors = { invalid_interval: '请输入 5–1440 的整数分钟', storage_failed: '保存失败，原设置保留', busy: '已有校正任务正在执行', not_configured: '尚未配置小鲸卡', operator_unreachable: '小鲸平台暂时无法连接', operator_auth_or_data_error: '平台登录失败或数据异常', service_unavailable: '小鲸服务暂不可用' };

function attach(view, M, selectedSlot) {
	var targetSlot = Number(selectedSlot());
	var root = view.root.querySelector('#mud-tr-xiaojing');
	root.innerHTML = '<div class="mud-tr-line"><h3 style="margin:0">小鲸 IoT 自动校正</h3><span data-id="state" role="status" aria-live="polite">正在读取…</span></div>' +
		'<div class="mud-tr-line"><span>平台剩余（上次校正）</span><strong data-id="remaining">--</strong></div>' +
		'<div class="mud-tr-line mud-tr-sub"><span data-id="quota">--</span><span data-id="used">--</span></div>' +
		'<div class="mud-tr-line mud-tr-sub"><span data-id="success">最近成功：--</span><span data-id="attempt">最近尝试：--</span></div>' +
		'<div class="mud-tr-warn" data-id="error" role="status"></div>' +
		'<div class="mud-note">同步只校正当前套餐周期，保留每日和每月历史。平台数值以最近成功时间为准。</div>' +
		'<div class="mud-tr-actions" style="align-items:center;gap:6px"><button class="mud-btn on" data-id="sync" disabled>立即同步校正</button><label class="mud-tr-sub" for="xiaojing-interval">每</label><input id="xiaojing-interval" data-id="interval" aria-label="自动刷新间隔（分钟）" type="number" min="5" max="1440" step="1" inputmode="numeric" style="width:64px;min-width:0;padding:6px;border:1px solid var(--hairline,#ccc);border-radius:6px;background:var(--surface,#fff);color:var(--text,#222)"><span class="mud-tr-sub">分钟</span><button class="mud-btn" data-id="save" disabled>保存</button></div>';
	var disposed = false, dirty = false, waiting = 0, baseline = '', last = {}, pending = false, readEpoch = 0;
	function el(id) { return root.querySelector('[data-id="' + id + '"]'); }
	function busy() { return pending || waiting || last.running || view._mutating || view._confirming || (view._csv && view._csv.busy); }
	function gb(n) { return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) + ' GB' : '--'; }
	function stamp(n) { return n ? new Date(n * 1000).toLocaleString() : '尚无记录'; }
	function paint(d) {
		last = d || {};
		if (!dirty) el('interval').value = (last.interval_seconds || 1200) / 60;
		el('state').textContent = !last.configured ? '未配置 / 服务不可用' : busy() ? '正在处理…' : !last.automatic_running ? '自动任务未运行' : last.ok && !last.stale ? '自动校正正常 · 每 ' + ((last.interval_seconds || 1200) / 60) + ' 分钟' : '等待重试 · 保留上次数据';
		el('remaining').textContent = gb(last.remaining_gb); el('quota').textContent = '平台周期额度：' + gb(last.quota_gb); el('used').textContent = '平台周期已用：' + gb(last.used_gb);
		el('success').textContent = '最近成功：' + stamp(last.synced_at); el('attempt').textContent = '最近尝试：' + stamp(Math.max(last.attempted_at || 0, last.synced_at || 0));
		el('error').textContent = last.error ? (errors[last.error] || '同步服务返回异常') : last.stale && last.synced_at ? '平台数据已过期，不代表实时余量。' : '';
		el('sync').disabled = !last.configured || !!busy(); el('save').disabled = !last.configured || !!busy(); el('interval').disabled = !last.configured || !!pending;
	}
	function refresh() {
		if (disposed) return Promise.resolve();
		var epoch = ++readEpoch;
		return get(targetSlot).catch(function() { return { error: 'service_unavailable' }; }).then(function(d) {
			if (disposed || epoch !== readEpoch) return;
			if (waiting) {
				var signature = JSON.stringify([d.synced_at, d.attempted_at, d.ok, d.error]);
				if (!d.running && (signature !== baseline || Date.now() - waiting > 65000)) {
					var changed = signature !== baseline; waiting = 0;
					if (changed && d.ok) { M.toast('小鲸平台流量已校正', { type: 'success' }); view.refresh(); }
					else if (!changed) M.toast('同步结果尚未确认，请检查状态', { type: 'error' });
				}
			}
			paint(d);
		});
	}
	el('interval').addEventListener('input', function() { dirty = true; });
	el('save').onclick = function() {
		if (busy() || !last.configured) return;
		var minutes = Number(el('interval').value);
		if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) { M.toast(errors.invalid_interval, { type: 'error' }); return; }
		pending = true; paint(last);
		M.confirmBox('保存刷新间隔？', '改为每 ' + minutes + ' 分钟查询；不立即同步或修改流量历史。', { okText: '保存' }).then(function(yes) {
			if (!yes || disposed) return;
			return configure(targetSlot, minutes * 60).then(function(r) { if (!r || !r.ok) throw new Error(errors[r && r.error] || '保存失败'); dirty = false; M.toast('刷新间隔已保存', { type: 'success' }); });
		}).catch(function(e) { if (!disposed) M.toast(e.message || '保存失败', { type: 'error' }); }).finally(function() { pending = false; if (!disposed) refresh(); });
	};
	el('sync').onclick = function() {
		if (busy() || !last.configured) return;
		pending = true; paint(last);
		M.confirmBox('使用小鲸平台数据校正？', '将更新当前 SIM 的套餐周期额度和已用量，每日及每月历史保留。', { okText: '立即校正' }).then(function(yes) {
			if (!yes || disposed) return;
			baseline = JSON.stringify([last.synced_at, last.attempted_at, last.ok, last.error]); waiting = Date.now();
			return sync(targetSlot).then(function(r) { if (!r || !r.ok) { waiting = 0; throw new Error(errors[r && r.error] || '同步任务启动失败'); } });
		}).catch(function(e) { waiting = 0; if (!disposed) M.toast(e.message || '同步失败', { type: 'error' }); }).finally(function() { pending = false; if (!disposed) refresh(); });
	};
	refresh();
	return { refresh: refresh, isBusy: busy, dispose: function() { disposed = true; readEpoch++; } };
}

return baseclass.extend({
	attach: attach
});
