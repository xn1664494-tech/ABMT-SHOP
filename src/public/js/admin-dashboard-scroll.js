(function(){
  'use strict';
  function fmt(n){ return (Number(n)||0).toLocaleString('vi-VN'); }
  function fmtDate(v){ var d=new Date(v); return isNaN(d.getTime())?'':d.toLocaleDateString('vi-VN'); }
  // Recent orders
  var roWrap = document.getElementById('recentOrdersWrap');
  var roBody = document.getElementById('recentOrdersBody');
  var roSentinel = document.getElementById('recentOrdersSentinel');
  var roEnd = document.getElementById('recentOrdersEnd');
  if(roWrap && roBody && window.IntersectionObserver && window.ABMT && window.ABMT.api){
    roWrap.classList.add('adm-scroll-panel');
    var roCursor = (roBody.querySelectorAll('tr').length) || 0;
    var roLoading = false, roDone = false;
    var roObs = new IntersectionObserver(function(entries){
      if(entries[0].isIntersecting && !roLoading && !roDone) loadMoreRO();
    }, { root: roWrap, threshold: 0.1 });
    if(roSentinel) roObs.observe(roSentinel);
    function loadMoreRO(){
      roLoading = true;
      var sk = document.createElement('tr'); sk.innerHTML='<td colspan="4"><div class="adm-skel-row"></div></td>'; roBody.appendChild(sk);
      window.ABMT.api.get('/api/admin/dashboard/recent-orders?cursor='+encodeURIComponent(roCursor)+'&limit=10')
        .then(function(res){
          if(sk.parentNode) sk.parentNode.removeChild(sk);
          var items = res && res.data && res.data.items ? res.data.items : [];
          items.forEach(function(o){
            var tr = document.createElement('tr');
            tr.innerHTML = '<td><span class="adm-code">'+(o.code||'Đơn hàng')+'</span></td><td>'+(o.customerName||'Khách hàng')+'</td><td>'+fmtDate(o.createdAt)+'</td><td class="adm-r">'+fmt(o.total)+'₫</td>';
            roBody.appendChild(tr);
          });
          if(res && res.data && res.data.nextCursor != null){ roCursor = res.data.nextCursor; }
          else { roDone = true; if(roEnd) roEnd.hidden=false; roObs.disconnect(); }
        }).catch(function(){ if(sk.parentNode) sk.parentNode.removeChild(sk); roDone=true; if(roEnd){ roEnd.hidden=false; roEnd.textContent='Không tải thêm được.'; } })
        .finally(function(){ roLoading=false; });
    }
  }
})();
