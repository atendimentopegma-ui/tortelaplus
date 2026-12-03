let sessionId = sessionStorage.getItem("tortela-central-session") || sessionStorage.getItem("tortela-rede-session") || "";
let summary = null;
let customerCrmView = "sales";
let currentModule = sessionStorage.getItem("tortela-central-module") || "overview";

const modules = [
  ["reports", "Relatorios", "Vendas e desempenho"],
  ["overview", "Painel", "Visao geral"],
  ["company", "Dados da empresa", "Empresa franqueadora"],
  ["franchisees", "Franqueados", "Cadastros e poderes"],
  ["users", "Usuarios da Central", "Acessos por setor"],
  ["myaccess", "Meu acesso", "Alterar minha senha"],
  ["sales", "Vendas", "Hora, dia e mes"],
  ["products", "Produtos", "Cadastro, lojas e estoque"],
  ["orders", "Pedidos", "Automaticos"],
  ["promotions", "Promocoes", "Rede ou unidades"],
  ["royalties", "Royalties", "Propaganda e taxas"],
  ["customers", "CRM", "Vendas por cliente"],
  ["finance", "Financeiro", "Contas e repasses"],
  ["permissions", "Permissoes", "Acesso das lojas"],
  ["fiscal", "Fiscal", "NF-e, NFC-e e cancelamentos"],
  ["terminals", "Terminais PDV", "Recibo ou NFC-e"],
  ["production", "Producao", "Capacidade"],
  ["deployment", "Implantacao", "Banco e seguranca"]
];

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function escapeAttr(value = "") {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const input = document.createElement("textarea");
  input.value = text;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.left = "-9999px";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
}

function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function amount(value) {
  return Number(value || 0).toLocaleString("pt-BR");
}

function saleChannelLabel(sale = {}) {
  const source = String(sale.channel || sale.source || sale.type || sale.seller || "").toLowerCase();
  if (source.includes("totem")) return "Totem local";
  if (source.includes("loja online") || source.includes("delivery") || source.includes("pedido online")) return "Loja online";
  if (source.includes("pdv")) return "PDV";
  if (source.includes("central do lojista")) return "Importado";
  if (source.includes("orcamento")) return "Orcamento";
  return sale.channel || sale.source || sale.type || "Venda da loja";
}

function groupedSales(keyFn) {
  const rows = new Map();
  (summary.salesDetails || []).forEach((sale) => {
    const key = keyFn(sale) || "-";
    const current = rows.get(key) || { key, count: 0, total: 0 };
    current.count += 1;
    current.total += Number(sale.total || sale.value || 0);
    rows.set(key, current);
  });
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

function brandMarkup() {
  return `<div class="tortela-logo"><img src="./assets/tortela/logo-tortela.gif" alt="Tortela" /></div>`;
}

async function api(path, options = {}) {
  const requestSession=sessionId;
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (requestSession) headers.Authorization = `Bearer ${requestSession}`;
  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error=new Error(payload.error || `Erro ${response.status}`);error.status=response.status;
    if(response.status===401&&requestSession&&requestSession===sessionId&&!path.startsWith('/api/provider/auth/')){
      sessionId='';summary=null;sessionStorage.removeItem('tortela-central-session');sessionStorage.removeItem('tortela-rede-session');
      renderLogin('Sua sessão expirou. Entre novamente para continuar de onde parou.');
    }
    throw error;
  }
  return payload;
}

function normalizeSummary(payload = {}) {
  return {
    totals: {},
    periods: { hour: 0, day: 0, week: 0, fortnight: 0, month: 0 },
    units: [],
    bestSellers: [],
    worstSellers: [],
    promotions: [],
    royalties: [],
    salesDetails: [],
    lowStockItems: [],
    automaticOrders: [],
    approvalRequests: [],
    manualStockDrops: [],
    fiscalSettings: [],
    finance: [],
    permissions: [],
    productionCapacity: [],
    customerConsumption: [],
    inactiveCustomers: [],
    whatsapp: {},
    whatsappGroupLeads: [],
    whatsappGroupQueue: [],
    deployment: { checks: [], blockers: [], warnings: [] },
    databaseIsolation: { expectedTenants: [], orphanSchemas: [], postgresActive: false, ready: false, mode: "" },
    ...payload,
    totals: { ...(payload.totals || {}) },
    periods: { hour: 0, day: 0, week: 0, fortnight: 0, month: 0, ...(payload.periods || {}) }
  };
}

function renderLogin(message = "") {
  byId("app").innerHTML = `
    <main class="login-shell tortela-login-shell">
      <section class="login-card">
        <div class="login-brand tortela-login-brand">
          ${brandMarkup()}
          <div><h1>Central Tortela</h1><p>Controle de unidades, vendas, estoque, fiscal, promocoes e producao.</p></div>
        </div>
        <form class="login-panel" id="network-login">
          <h2>Acesso da administracao</h2>
          ${message?`<p class="helper" role="status">${escapeHtml(message)}</p>`:""}
          <div class="field"><label>Usuario</label><input id="network-user" autocomplete="username" required /></div>
          <div class="field"><label>Senha</label><input id="network-password" type="password" autocomplete="current-password" required /></div>
          <button class="btn primary" type="submit">Entrar</button>
        </form>
      </section>
    </main>`;
  byId("network-login").addEventListener("submit", login);
}

async function login(event) {
  event.preventDefault();
  try {
    const result = await api("/api/provider/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: byId("network-user").value, password: byId("network-password").value })
    });
    sessionId = result.sessionId;
    sessionStorage.setItem("tortela-central-session", sessionId);
    sessionStorage.setItem("tortela-rede-session", sessionId);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function boot() {
  if (!sessionId) return renderLogin();
  try {
    summary = normalizeSummary(await api("/api/network/summary"));
    render();
  } catch (error) {
    if(error.status===401||!sessionId)return renderLogin('Sua sessão expirou. Entre novamente para continuar de onde parou.');
    if(summary){render();alert('Não foi possível atualizar a Central. '+error.message);return;}
    byId('app').innerHTML=`<main class="login-shell"><section class="network-card"><h2>Não foi possível carregar a Central</h2><p role="status">${escapeHtml(error.message)}</p><button class="btn primary" id="retry-central">Tentar novamente</button></section></main>`;
    byId('retry-central').onclick=boot;
  }
}

function render() {
  if(!centralModuleAllowed(currentModule))currentModule=modules.find(([key])=>centralModuleAllowed(key))?.[0]||"myaccess";
  byId("app").innerHTML = `
    <header class="topbar tortela-topbar">
      <div class="brand">${brandMarkup()}<div><strong>Central do Administrador</strong><small>Gestao e acessos dos franqueados</small></div></div>
      <div class="top-right">
        <button class="btn network-white" id="refresh">Atualizar</button>
        <a class="btn network-white" href="./loja.html">Loja online</a>
        <a class="btn network-white" href="./index.html">Abrir sistema</a>
        <button class="btn network-white" id="logout">Sair</button>
      </div>
    </header>
    <main class="network-shell">
      <div class="network-dashboard">
        <aside class="network-nav">${renderNav()}</aside>
        <section class="network-stage">${renderCurrentModule()}</section>
      </div>
    </main>`;
  window.CentralModern?.decorate();
  bindRender();
}

function centralModuleAllowed(key) {
  if(key==="company")return (summary.centralPermissions||[]).includes("deployment");
  return key === "myaccess" || (summary.centralPermissions || modules.map(([key])=>key)).includes(key);
}
function renderNav() {
  return modules.filter(([key])=>centralModuleAllowed(key)).map(([key, label, detail]) => `
    <button data-network-module="${key}" class="${currentModule === key ? "active" : ""}">
      ${label}<small>${detail}</small>
    </button>`).join("");
}

function renderCurrentModule() {
  if(!centralModuleAllowed(currentModule))currentModule=modules.find(([key])=>centralModuleAllowed(key))?.[0]||"myaccess";
  const renderers = {
    overview: renderOverview,
    company: () => `<div class="network-module"><h1>Dados da empresa — Central da rede</h1><section class="network-card" id="central-company-profile"></section></div>`,
    franchisees: () => window.CentralAdministration.render("franchisees"),
    users: () => window.CentralAdministration.render("users"),
    myaccess: () => window.CentralAdministration.render("myaccess"),
    sales: renderSales,
    products: renderProducts,
    orders: renderOrders,
    promotions: renderPromotions,
    royalties: renderRoyalties,
    customers: renderCustomers,
    finance: renderFinance,
    permissions: renderPermissions,
    fiscal: renderFiscalCancellations,
    terminals: renderPdvTerminals,
    production: renderProduction,
    deployment: renderDeployment,
    reports: renderReports
  };
  return (renderers[currentModule] || renderOverview)();
}

function moduleTitle(title, detail, action = "") {
  return `<div class="network-module-title"><div><h1>${title}</h1><p>${detail}</p></div>${action}</div>`;
}

function kpi(label, value, note = "") {
  return `<div class="network-card kpi"><small>${label}</small><strong>${value}</strong>${note ? `<span>${note}</span>` : ""}</div>`;
}

function table(headers, rows, empty = "Sem registros.") {
  return `<div class="network-table-wrap"><table>
    <thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead>
    <tbody>${rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}">${empty}</td></tr>`}</tbody>
  </table></div>`;
}

function unitName(unit = {}) {
  return escapeHtml(unit.tradeName || unit.name || unit.tenantName || unit.tenantCode || "Unidade");
}

function unitRegistrationUrl(unit = {}) {
  return unit.registrationUrl || `${location.origin}/cadastro-cliente.html?unidade=${encodeURIComponent(unit.tenantCode || "")}`;
}

function renderOverview() {
  const totals = summary.totals || {};
  const pendingApprovals = (summary.approvalRequests || []).filter((row) => row.status === "Pendente");
  return `<div class="network-module">
    ${moduleTitle("Painel da Central Tortela", "Resumo operacional das unidades sem misturar os bancos de dados.")}
    <div class="network-grid four">
      ${kpi("Faturamento", money(totals.salesTotal))}
      ${kpi("Vendas", amount(totals.salesCount))}
      ${kpi("Ticket medio rede", money((totals.salesTotal || 0) / Math.max(1, totals.salesCount || 0)))}
      ${kpi("Aprovacoes pendentes", amount(pendingApprovals.length), pendingApprovals.length ? "acao da Central" : "sem pendencia")}
    </div>
    ${pendingApprovals.length ? `<section class="network-card">
      <h2>Alertas automaticos das lojas</h2>
      ${table(["Unidade", "Tipo", "Detalhe", "Justificativa", "Solicitado por"], pendingApprovals.slice(0, 8).map((row) => [
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(row.title || row.type || "-"),
        escapeHtml(row.detail || "-"),
        escapeHtml(row.justification || "-"),
        `${escapeHtml(row.requestedBy || "-")}<br><small>${escapeHtml(String(row.requestedAt || "").slice(0, 16).replace("T", " "))}</small>`
      ]))}
    </section>` : ""}
    <section class="network-card">
      <h2>Unidades e links de cadastro</h2>
      ${table(["Unidade", "Vendas", "Ticket medio", "Notas", "Clientes", "Produtos", "Estoque baixo", "Cadastro publico", "Loja online"], summary.units.map((unit) => [
        `<strong>${unitName(unit)}</strong><br><small>${escapeHtml(unit.tenantCode || "")}</small>`,
        `${money(unit.salesTotal)}<br><small>${amount(unit.salesCount)} vendas</small>`,
        money(unit.averageTicket || 0),
        `${amount(unit.fiscalAuthorized)} autorizadas<br><small>${amount(unit.fiscalPending)} pendentes</small>`,
        amount(unit.customers),
        amount(unit.products),
        amount(unit.lowStock),
        `<button class="btn copy-registration" data-link="${escapeAttr(unitRegistrationUrl(unit))}">Copiar link</button>`,
        `<a class="btn" href="./loja.html?unidade=${encodeURIComponent(unit.tenantCode || "")}">Abrir loja</a>`
      ]))}
    </section>
  </div>`;
}

function renderSales() {
 return `<div class="network-module">${moduleTitle("Vendas e fechamentos da rede", "Relatorios por franqueado, periodo, produto e caixa.")}<section class="network-card" id="network-sales-reports"></section></div>`;
}

function renderProducts() {
  const lowStock = summary.lowStockItems || [];
  const units = [...new Map(lowStock.map(row => [row.tenantCode, row.unit || row.tenantCode]))]
    .filter(([code]) => code)
    .sort((a, b) => String(a[1]).localeCompare(String(b[1]), "pt-BR"));
  return `<div class="network-module network-products">
    ${moduleTitle("Produtos e estoque", "Cadastre produtos para as lojas e acompanhe o estoque de cada unidade.")}
    <section class="network-card" id="network-product-catalog"></section>
    <section class="network-card network-stock-guide">
      <div><h2>Chegou mercadoria?</h2><p>Digite a quantidade que chegou na linha do produto e clique em Somar. Para compras com nota fiscal em XML, use Compras na Retaguarda.</p></div>
      <a class="btn primary" href="https://tortelaplus.com.br/index.html#module=stock&amp;stock=movimento">Registrar entrada de estoque</a>
    </section>
    <section class="network-card">
      <h2>Estoque para repor</h2>
      <div class="network-stock-filters">
        <label>Buscar produto<input id="network-stock-search" type="search" placeholder="Digite o nome do produto"></label>
        <label>Unidade<select id="network-stock-unit"><option value="">Todas as unidades</option>${units.map(([code, name]) => `<option value="${escapeHtml(code)}">${escapeHtml(name)}</option>`).join("")}</select></label>
      </div>
      <p id="network-stock-count" role="status"></p>
      <p id="network-stock-feedback" role="status"></p>
      <div id="network-stock-results"></div>
      ${lowStock.length >= 80 ? '<p class="helper">Esta lista exibe até 80 itens sinalizados pela Central. Consulte os saldos completos na Retaguarda da unidade.</p>' : ""}
    </section>
    <details class="network-card network-product-ranking">
      <summary>Ranking de vendas</summary>
      <div class="network-grid two">
        <section><h3>Mais vendidos</h3>${table(["Produto", "Unidade", "Qtd."], (summary.bestSellers || []).map(row => [escapeHtml(row.product), escapeHtml(row.unit), amount(row.value)]))}</section>
        <section><h3>Menos vendidos</h3>${table(["Produto", "Unidade", "Qtd."], (summary.worstSellers || []).map(row => [escapeHtml(row.product), escapeHtml(row.unit), amount(row.value)]))}</section>
      </div>
    </details>
  </div>`;
}

function bindNetworkStockFilters() {
  const search = byId("network-stock-search");
  if (!search) return;
  const unit = byId("network-stock-unit");
  const normalizeSearch = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const lowStock = [...(summary.lowStockItems || [])].sort((a, b) =>
    Number(a.stock > 0) - Number(b.stock > 0) || Number(b.suggested) - Number(a.suggested)
  );
  const results = byId("network-stock-results");
  const feedback = byId("network-stock-feedback");
  const drafts = new Map();
  function update() {
    const query = normalizeSearch(search.value);
    const rows = lowStock.filter(row =>
      (!unit.value || row.tenantCode === unit.value) && normalizeSearch(row.product || row.description).includes(query)
    );
    byId("network-stock-count").textContent = rows.length === 1 ? "1 item sinalizado" : `${rows.length} itens sinalizados`;
    results.innerHTML = table(
      ["Produto", "Unidade", "Saldo", "Mínimo", "Reposição sugerida", "Quantidade que chegou"],
      rows.map(row => {
        const quantity = value => `${amount(value)} ${escapeHtml(row.productUnit || "")}`.trim();
        const status = Number(row.stock) < 0 ? "Saldo negativo" : Number(row.stock) === 0 ? "Sem estoque" : Number(row.stock) > Number(row.minStock) ? "Estoque atualizado" : "Estoque baixo";
        const index = lowStock.indexOf(row);
        const draft = drafts.get(index);
        return [
          `<strong>${escapeHtml(row.product || row.description)}</strong>`,
          escapeHtml(row.unit || row.tenantCode),
          `${quantity(row.stock)} <span class="badge ${Number(row.stock) <= 0 ? "danger" : "warn"}">${status}</span>`,
          quantity(row.minStock),
          `<strong>${quantity(row.suggested)}</strong>`,
          row.requiresTraceability ? "Informe lote ou série na Retaguarda." : row.productId == null ? "Disponível na Retaguarda" :
          `<form class="network-stock-receipt" data-row="${index}">
            <input type="number" min="0.001" max="1000000" step="0.001" required inputmode="decimal" placeholder="Ex. 20"
              aria-label="Quantidade recebida de ${escapeHtml(row.product)} em ${escapeHtml(row.unit || row.tenantCode)}" value="${escapeHtml(draft?.value || "")}" ${draft?.locked ? "readonly" : ""}>
            <button class="btn primary" type="submit" ${draft?.busy ? "disabled" : ""}>Somar</button>
            <small aria-live="polite"></small>
          </form>`
        ];
      }),
      lowStock.length ? "Nenhum produto corresponde aos filtros." : "Nenhum item sinalizado para reposição."
    );
  }
  function preview(form) {
    const row = lowStock[Number(form.dataset.row)];
    const quantity = Number(form.querySelector("input").value);
    form.querySelector("small").textContent = quantity > 0
      ? `Novo saldo previsto: ${amount(Math.round((Number(row.stock) + quantity) * 1000) / 1000)} ${row.productUnit || ""}`
      : "";
  }
  results.addEventListener("input", event => {
    const form = event.target.closest("form[data-row]");
    if (!form) return;
    drafts.set(Number(form.dataset.row), { value: event.target.value });
    preview(form);
  });
  results.addEventListener("submit", async event => {
    const form = event.target.closest("form[data-row]");
    if (!form) return;
    event.preventDefault();
    const index = Number(form.dataset.row);
    const row = lowStock[index];
    const input = form.querySelector("input");
    const draft = drafts.get(index) || { value: input.value };
    if (draft.busy || !form.reportValidity()) return;
    draft.operationId ||= crypto.randomUUID();
    draft.busy = draft.locked = true;
    drafts.set(index, draft);
    input.readOnly = true;
    form.querySelector("button").disabled = true;
    feedback.textContent = "Registrando entrada…";
    try {
      const result = await api("/api/network/stock-receipts", { method: "POST",
        body: JSON.stringify({ tenantCode: row.tenantCode, productId: row.productId, quantity: Number(draft.value), operationId: draft.operationId })
      });
      row.stock = result.stock;
      row.suggested = Math.max(0, Number(row.minStock) - result.stock);
      drafts.delete(index);
      feedback.textContent = `${row.product} · ${row.unit || row.tenantCode} · novo saldo: ${amount(result.stock)} ${row.productUnit || ""}`;
    } catch (error) {
      draft.busy = false;
      if (error.status >= 400 && error.status < 500) {
        draft.locked = false;
        delete draft.operationId;
      }
      feedback.textContent = error.message;
    }
    update();
  });
  search.addEventListener("input", update);
  unit.addEventListener("change", update);
  update();
}

function approvalList(rows, approveLabel, empty) {
  return rows.length ? `<ul class="network-approval-list">${rows.map(row => {
    const key = `${escapeHtml(row.tenantCode)}:${Number(row.id)}`;
    return `<li>
      <div>
        <strong>${escapeHtml(row.detail || row.title)}</strong>
        <div>${escapeHtml(row.unit || row.tenantCode)} · ${escapeHtml(row.requestedBy || "-")}</div>
        ${row.justification ? `<small>${escapeHtml(row.justification)}</small>` : ""}
      </div>
      <div class="network-approval-actions">
        <button type="button" class="btn primary" data-approve-request="${key}">${approveLabel}</button>
        <button type="button" class="btn danger" data-reject-request="${key}">Negar</button>
      </div>
    </li>`;
  }).join("")}</ul>` : `<p>${empty}</p>`;
}

function renderOrders() {
  const requests = summary.approvalRequests || [];
  const pending = requests.filter(row => row.status === "Pendente");
  const entries = pending.filter(row => row.type === "stock_receipt");
  const adjustments = pending.filter(row => row.type === "stock_adjustment");
  const others = pending.filter(row => !["stock_receipt", "stock_adjustment"].includes(row.type));
  const resolved = requests.filter(row => row.type === "stock_receipt" && row.status !== "Pendente");
  return `<div class="network-module compact">
    ${moduleTitle("Pedidos", "Entradas de mercadoria, ajustes e reposição das unidades.")}
    <section class="network-card">
      <h2>Entradas de mercadoria (${entries.length} pendentes)</h2>
      ${approvalList(entries, "Aprovar entrada", "Nenhuma entrada aguardando aprovação.")}
      ${resolved.length ? `<details><summary>Histórico de entradas decididas</summary>
        ${table(["Unidade", "Produto e quantidade", "Status"], resolved.map(row => [
          escapeHtml(row.unit || row.tenantCode), escapeHtml(row.detail), escapeHtml(row.status)
        ]))}
      </details>` : ""}
    </section>
    <section class="network-card">
      <h2>Ajustes manuais de estoque (${adjustments.length} pendentes)</h2>
      ${approvalList(adjustments, "Autorizar ajuste", "Nenhum ajuste aguardando autorização.")}
    </section>
    ${others.length ? `<section class="network-card"><h2>Outras aprovações</h2>
      ${approvalList(others, "Autorizar", "")}
    </section>` : ""}
    <section class="network-card">
      <h2>QR de remessa da Central</h2>
      <form class="network-form" id="shipment-qr-form">
        <div class="field"><label>Unidade destino</label><input id="shipment-tenant" placeholder="Codigo da unidade de destino" /></div>
        <div class="field full"><label>Itens da remessa</label><textarea id="shipment-items" rows="4" placeholder='[{"productId":5014,"qty":10},{"barcode":"7890000000011","qty":5}]'></textarea></div>
        <button class="btn primary full" type="submit">Gerar QR da remessa</button>
      </form>
      <div id="shipment-qr-result" class="network-qr-result"></div>
    </section>
    <section class="network-card">
      ${table(["Unidade", "Data", "Origem", "Itens", "Custo estimado", "Status"], summary.automaticOrders.map((order) => [
        escapeHtml(order.unit || order.tradeName || order.tenantCode || "-"),
        escapeHtml(order.date || order.createdAt || "-"),
        escapeHtml(order.origin || "Estoque minimo"),
        `${amount(order.totalItems || (order.items || []).length)}<br><small>${escapeHtml((order.items || []).slice(0, 3).map((item) => item.description).join(", "))}</small>`,
        money(order.estimatedCost || 0),
        escapeHtml(order.status || "Enviado")
      ]))}
    </section>
  </div>`;
}

function renderPromotions() {
  return `<div class="network-module">
    ${moduleTitle("Promocoes e tabela de precos", "Cadastre precos e campanhas somente pela Central, por rede, regiao ou unidade.")}
    <section class="network-card">
      <h2>Tabela de precos por regiao/unidade</h2>
      <form class="network-form" id="price-table-form">
        <div class="field"><label>Aplicar em</label><select id="price-table-scope"><option value="all">Toda a rede</option><option value="region">Regiao/UF</option><option value="selected">Unidades selecionadas</option></select></div>
        <div class="field"><label>Regiao/UF</label><input id="price-table-region" placeholder="SP, RJ ou Zona Leste" /></div>
        <div class="field wide"><label>Unidades</label><input id="price-table-units" placeholder="Codigos das unidades separados por virgula" /></div>
        <div class="field wide"><label>Produto</label><input id="price-table-product" required /></div>
        <div class="field"><label>Preco autorizado</label><input id="price-table-price" type="number" step="0.01" min="0" required /></div>
        <div class="field full"><label>Justificativa/observacao</label><input id="price-table-note" /></div>
        <button class="btn primary full" type="submit">Aplicar tabela pela Central</button>
      </form>
    </section>
    <section class="network-card">
      <form class="network-form" id="promotion-form">
        <div class="field"><label>Aplicar em</label><select id="promotion-scope"><option value="all">Toda a rede</option><option value="selected">Unidades selecionadas</option></select></div>
        <div class="field wide"><label>Unidades</label><input id="promotion-units" placeholder="Codigos das unidades separados por virgula" /></div>
        <div class="field wide"><label>Produto</label><input id="promotion-product" required /></div>
        <div class="field"><label>Preco</label><input id="promotion-price" type="number" step="0.01" min="0" required /></div>
        <div class="field"><label>Inicio</label><input id="promotion-from" type="date" /></div>
        <div class="field"><label>Fim</label><input id="promotion-to" type="date" /></div>
        <div class="field full"><label>Observacao</label><input id="promotion-note" /></div>
        <button class="btn primary full" type="submit">Disparar promocao</button>
      </form>
    </section>
    <section class="network-card">
      <h2>Promocoes ativas</h2>
      ${table(["Produto", "Unidade", "Preco", "Validade"], summary.promotions.map((row) => [
        escapeHtml(row.product),
        escapeHtml(row.unit || row.scope || "Rede"),
        money(row.price || row.value),
        escapeHtml([row.from, row.to].filter(Boolean).join(" ate ") || "-")
      ]))}
    </section>
  </div>`;
}

async function submitPromotion(event) {
  event.preventDefault();
  const body = {
    scope: byId("promotion-scope").value,
    tenantCodes: byId("promotion-units").value.split(",").map((item) => item.trim()).filter(Boolean),
    product: byId("promotion-product").value,
    price: Number(byId("promotion-price").value || 0),
    from: byId("promotion-from").value,
    to: byId("promotion-to").value,
    note: byId("promotion-note").value
  };
  try {
    const result = await api("/api/network/promotions", { method: "POST", body: JSON.stringify(body) });
    alert(`Promocao enviada para ${amount(result.appliedUnits || 0)} unidade(s).`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function submitPriceTable(event) {
  event.preventDefault();
  const scope = byId("price-table-scope").value;
  const region = byId("price-table-region").value.trim();
  const body = {
    scope: scope === "selected" ? "selected" : "all",
    tenantCodes: byId("price-table-units").value.split(",").map((item) => item.trim()).filter(Boolean),
    product: byId("price-table-product").value,
    price: Number(byId("price-table-price").value || 0),
    from: new Date().toISOString().slice(0, 10),
    to: "",
    note: `Tabela de preco Central ${scope}${region ? ` - ${region}` : ""}. ${byId("price-table-note").value}`
  };
  try {
    const result = await api("/api/network/promotions", { method: "POST", body: JSON.stringify(body) });
    alert(`Tabela aplicada pela Central em ${amount(result.appliedUnits || 0)} unidade(s).`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

function generateShipmentQr(event) {
  event.preventDefault();
  const result = byId("shipment-qr-result");
  let items = [];
  try {
    items = JSON.parse(byId("shipment-items").value || "[]");
  } catch {
    alert("Itens invalidos. Use JSON com productId/barcode e qty.");
    return;
  }
  if (!Array.isArray(items) || !items.length) return alert("Informe ao menos um item.");
  const payload = {
    type: "tortela-central-shipment",
    shipmentId: `REM-${Date.now()}`,
    tenantCode: byId("shipment-tenant").value.trim(),
    issuedAt: new Date().toISOString(),
    items
  };
  const text = JSON.stringify(payload);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(text)}`;
  result.innerHTML = `<div class="network-qr-box"><img src="${qrUrl}" alt="QR remessa Central" /><textarea readonly rows="5">${escapeHtml(text)}</textarea></div>`;
}

function renderFinance() {
  return `<div class="network-module compact">
    ${moduleTitle("Financeiro das franquias", "Contas a pagar, receber e controle de pagamento das unidades.")}
    <section class="network-card">
      ${table(["Unidade", "A receber", "A pagar", "Taxas em aberto", "Taxas pagas", "Situacao"], summary.finance.map((row) => [
        escapeHtml(row.unit || row.tradeName || row.tenantCode || "-"),
        money(row.receivables || 0),
        money(row.payables || 0),
        money(row.franchiseOpen || row.open || 0),
        money(row.franchisePaid || row.paid || 0),
        escapeHtml(row.status || "Acompanhar")
      ]))}
    </section>
  </div>`;
}

function renderRoyalties() {
  const rows = summary.royalties || [];
  const total = rows.reduce((sum, row) => sum + Number(row.total || 0), 0);
  const open = rows.reduce((sum, row) => sum + Number(row.open || 0), 0);
  return `<div class="network-module compact">
    ${moduleTitle("Royalties da Rede Tortela", "Propaganda, faturamento, tecnologia, fundo de marketing, campanhas e minimo mensal.", `<button class="btn primary" id="generate-royalties">Gerar cobrancas do mes</button>`)}
    <div class="network-grid three">
      ${kpi("Royalties previstos", money(total))}
      ${kpi("Em aberto", money(open))}
      ${kpi("Unidades", amount(rows.length))}
    </div>
    <section class="network-card">
      ${table(["Unidade", "Base vendas", "Propaganda", "Royalties", "Tecnologia", "Marketing", "Campanha", "Minimo", "Total", "Status"], rows.map((row) => [
        escapeHtml(row.unit || row.tenantCode || "-"),
        money(row.salesBase || 0),
        money(row.advertising || 0),
        money(row.salesRoyalty || 0),
        money(row.technology || 0),
        money(row.marketingFund || 0),
        money(row.campaignFee || 0),
        money(row.minimumComplement || 0),
        `<strong>${money(row.total || 0)}</strong>`,
        escapeHtml(row.status || "A gerar")
      ]))}
    </section>
  </div>`;
}

function renderCustomers(){
 const tabs=`<div class="network-actions"><button class="btn ${customerCrmView==='sales'?'primary':''}" data-customer-view="sales" type="button">Vendas por cliente</button><button class="btn ${customerCrmView==='campaigns'?'primary':''}" data-customer-view="campaigns" type="button">Campanhas e WhatsApp</button><button class="btn ${customerCrmView==='leads'?'primary':''}" data-customer-view="leads" type="button">Cadastros online / não atendidos</button></div>`;
 const leads='<div class="network-module network-module-flow"><section class="network-card" id="customer-web-leads"></section></div>';
 return tabs+(customerCrmView==='leads'?leads:customerCrmView==='sales'?`<div class="network-module network-module-flow"><section class="network-card" id="customer-sales-panel"><p role="status">Carregando vendas por cliente…</p></section></div>`:renderCustomerCampaigns());
}
function renderCustomerCampaigns() {
  const consumptionRows = summary.customerConsumption || [];
  const inactiveRows = summary.inactiveCustomers || [];
  const whatsapp = summary.whatsapp || {};
  const whatsappLeads = summary.whatsappGroupLeads || [];
  const whatsappQueue = summary.whatsappGroupQueue || [];
  return `<div class="network-module compact network-module-flow">
    ${moduleTitle("CRM da rede", "Consumo por unidade, retorno de compra e lista de clientes sem compra ha 30 dias ou mais.")}
    <section class="network-card" id="customer-campaign-panel"><p role="status">Carregando campanhas e conexão oficial da Meta…</p></section>
    <div class="network-grid three">
      ${kpi("Clientes com compra", amount(consumptionRows.length))}
      ${kpi("Sem comprar 30+ dias", amount(inactiveRows.length))}
      ${kpi("Autorizados no grupo", amount(whatsappLeads.length))}
    </div>
    <section class="network-card">
      <h2>Integração de grupos WhatsApp da Central</h2><p>Dados existentes para entrada em grupos e integração Genérico/W-API. A conexão oficial da Meta para campanhas fica no painel de campanhas acima.</p>
      <form class="network-form" id="whatsapp-settings-form">
        <div class="field"><label>Nome da conta</label><input id="whatsapp-account-name" value="${escapeAttr(whatsapp.accountName || "Central Tortela")}" /></div>
        <div class="field"><label>Numero WhatsApp oficial</label><input id="whatsapp-phone" value="${escapeAttr(whatsapp.phone || "")}" placeholder="55 11 99999-9999" /></div>
        <div class="field"><label>Link do grupo Tortela</label><input id="whatsapp-group-url" value="${escapeAttr(whatsapp.groupInviteUrl || "")}" placeholder="https://chat.whatsapp.com/..." /></div>
        <div class="field"><label>ID do grupo na API</label><input id="whatsapp-group-id" value="${escapeAttr(whatsapp.groupId || "")}" placeholder="ID informado pela integradora" /></div>
        <div class="field"><label>Modo integracao</label><select id="whatsapp-integration-mode"><option value="generic" ${whatsapp.integrationMode === "generic" ? "selected" : ""}>Generico</option><option value="wapi" ${whatsapp.integrationMode === "wapi" ? "selected" : ""}>W-API</option></select></div>
        <div class="field"><label>URL API/integradora</label><input id="whatsapp-api-url" value="${escapeAttr(whatsapp.apiUrl || "")}" placeholder="https://api.whatsapp..." /></div>
        <div class="field"><label>Token API</label><input id="whatsapp-api-token" type="password" placeholder="${whatsapp.apiTokenConfigured ? "Token configurado" : "Informe quando contratar a API"}" /></div>
        <button class="btn primary" type="submit">Salvar WhatsApp</button>
      </form>
    </section>
    <section class="network-card">
      <h2>Automacao de entrada no grupo</h2>
      ${table(["Cliente", "WhatsApp", "Unidade", "Status", "Detalhe", "Atualizado"], whatsappQueue.map((row) => [
        escapeHtml(row.customer || "-"),
        escapeHtml(row.phone || "-"),
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(row.status || "-"),
        escapeHtml(row.detail || "-"),
        escapeHtml(String(row.updatedAt || row.createdAt || "").slice(0, 19).replace("T", " ") || "-")
      ]), "Nenhuma tentativa automatica registrada ainda.")}
    </section>
    <section class="network-card">
      <h2>Autorizados para grupo da Tortela</h2>
      ${table(["Cliente", "WhatsApp", "Nascimento", "Unidade", "Cidade", "Autorizado em"], whatsappLeads.map((row) => [
        escapeHtml(row.customer || "-"),
        escapeHtml(row.phone || "-"),
        escapeHtml(row.birthDate || "-"),
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(row.city || "-"),
        escapeHtml(String(row.authorizedAt || "").slice(0, 10) || "-")
      ]), "Nenhum cliente autorizou inclusao no grupo ainda.")}
    </section>
    <section class="network-card">
      <h2>Consumo entre unidades</h2>
      ${table(["Cliente", "Documento", "Unidades", "Compras", "Total", "Ultima compra", "Mais consumidos"], consumptionRows.map((row) => [
        `<strong>${escapeHtml(row.customer || "-")}</strong><br><small>${escapeHtml(row.whatsapp || "")}</small>`,
        escapeHtml(row.document || "-"),
        escapeHtml((row.units || []).join(", ") || "-"),
        amount(row.purchases || 0),
        money(row.total || 0),
        `${escapeHtml(String(row.lastPurchase || "").slice(0, 10) || "-")}<br><small>${row.daysSinceLastPurchase === null || row.daysSinceLastPurchase === undefined ? "-" : `${amount(row.daysSinceLastPurchase)} dias`}</small>`,
        escapeHtml((row.favoriteProducts || []).map((item) => item.product).join(", ") || "-")
      ]))}
    </section>
    <section class="network-card">
      <h2>Recuperacao por WhatsApp</h2>
      ${table(["Cliente", "WhatsApp", "Dias sem comprar", "Ultima compra", "Sugestao"], inactiveRows.map((row) => [
        escapeHtml(row.customer || "-"),
        escapeHtml(row.whatsapp || "-"),
        amount(row.daysSinceLastPurchase || 0),
        escapeHtml(String(row.lastPurchase || "").slice(0, 10) || "-"),
        "Enviar campanha de retorno"
      ]), "Nenhum cliente com 30 dias ou mais sem compra.")}
    </section>
  </div>`;
}

function renderFiscalCancellations(){return `<div class="network-module">${moduleTitle('Fiscal das unidades','Selecione o franqueado para consultar e cancelar NF-e e NFC-e.')}<section class="network-card"><div class="field"><label>Unidade<select id="fiscal-cancel-unit">${summary.permissions.map(row=>`<option value="${escapeAttr(row.tenantCode)}">${escapeHtml(row.unit||row.tradeName||row.tenantCode)}</option>`).join('')}</select></label></div></section><section class="network-card" id="fiscal-cancellation-panel"></section></div>`;}
function renderPdvTerminals() {
  return `<div class="network-module compact">${moduleTitle("Emissao dos terminais PDV", "Escolha a unidade e configure recibo nao fiscal ou NFC-e para cada terminal.")}
    <section class="network-card" style="min-height:0"><div class="field"><label>Unidade<select id="terminal-unit">${summary.permissions.map(row => `<option value="${escapeAttr(row.tenantCode)}">${escapeHtml(row.unit || row.tradeName || row.tenantCode)}</option>`).join("")}</select></label></div></section>
    <section class="network-card" id="pdv-terminal-settings"></section></div>`;
}

function renderPermissions() {
  return `<div class="network-module compact">
    ${moduleTitle("Permissoes dos franqueados", "Bloqueio, terminais, sessoes e modulos liberados por unidade.")}
    <section class="network-card">
      ${table(["Unidade", "Status", "Licenca", "Terminais", "Sessoes", "Modulos", "Acao"], summary.permissions.map((row) => [
        escapeHtml(row.unit || row.tradeName || row.tenantCode || "-"),
        `<span class="badge ${row.blocked ? "danger" : "ok"}">${escapeHtml(row.status || (row.blocked ? "Bloqueada" : "Ativo"))}</span>`,
        `${escapeHtml(row.licenseExpiresAt || "-")}<br><small>${amount(row.licenseRemainingDays || 0)} dia(s) | periodo ${amount(row.renewalDays || 30)}</small>`,
        `${amount(row.terminalsUsed || row.activeSessions || 0)} / ${amount(row.terminalsLimit || 0)}`,
        amount(row.activeSessions || 0),
        escapeHtml(Array.isArray(row.modules) ? row.modules.join(", ") : (row.modules || "Todos")),
        `<button class="btn primary" data-license-release="${escapeAttr(row.tenantCode)}" data-days="${Number(row.renewalDays || 30)}">Boleto pago</button> <button class="btn" data-license-counter="${escapeAttr(row.tenantCode)}" data-days="${Number(row.renewalDays || 30)}">Gerar contra-senha</button> <button class="btn" data-license-expire="${escapeAttr(row.tenantCode)}">Pedir verificacao</button> <button class="btn ${row.blocked ? "primary" : "danger"}" data-tenant-status="${escapeAttr(row.tenantCode)}" data-status="${row.blocked ? "Ativo" : "Inadimplente"}">${row.blocked ? "Liberar" : "Neutralizar"}</button> <button class="btn" data-clear-sessions="${escapeAttr(row.tenantCode)}">Encerrar sessoes</button>`
      ]))}
    </section>
  </div>`;
}

async function updateTenantStatus(tenantCode, status) {
  const message = status === "Ativo"
    ? `Liberar novamente a unidade ${tenantCode}?`
    : `Neutralizar a unidade ${tenantCode}? O acesso da loja sera bloqueado e as sessoes abertas serao encerradas.`;
  if (!confirm(message)) return;
  try {
    await api(`/api/provider/tenant/${encodeURIComponent(tenantCode)}`, {
      method: "POST",
      body: JSON.stringify({ status })
    });
    alert(status === "Ativo" ? "Unidade liberada." : "Unidade neutralizada.");
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function clearTenantSessions(tenantCode) {
  if (!confirm(`Encerrar todas as sessoes abertas da unidade ${tenantCode}?`)) return;
  try {
    await api(`/api/provider/tenant/${encodeURIComponent(tenantCode)}/sessions`, { method: "DELETE" });
    alert("Sessoes encerradas.");
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function generateLicenseCounter(tenantCode, days) {
  const challenge = (prompt(`Informe o codigo de verificacao enviado pelo lojista da unidade ${tenantCode}:`) || "").trim().toUpperCase();
  if (!challenge) return;
  const period = Number(prompt("Liberar por quantos dias?", String(days || 30)) || days || 30);
  try {
    const result = await api("/api/licenses/counter", {
      method: "POST",
      body: JSON.stringify({ tenantCode, challenge, days: period })
    });
    alert(`Contra-senha da unidade ${tenantCode}: ${result.counterPassword}\nValidade solicitada: ${amount(result.days)} dia(s).`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function releaseLicensePaid(tenantCode, days) {
  const period = Number(prompt("Liberar por quantos dias?", String(days || 30)) || days || 30);
  if (!confirm(`Confirmar pagamento e liberar a unidade ${tenantCode} por ${period} dia(s)?`)) return;
  try {
    const result = await api("/api/licenses/release", {
      method: "POST",
      body: JSON.stringify({ tenantCode, days: period, status: "Ativo" })
    });
    alert(`Unidade liberada ate ${result.licenseExpiresAt}.`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function expireLicenseNow(tenantCode) {
  if (!confirm(`Forcar a unidade ${tenantCode} a pedir codigo de verificacao no proximo acesso?`)) return;
  try {
    const result = await api("/api/licenses/expire", {
      method: "POST",
      body: JSON.stringify({ tenantCode })
    });
    alert(`Verificacao solicitada. Codigo base atual: ${result.challenge}`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

function renderProduction() {
  return `<div class="network-module compact">
    ${moduleTitle("Producao e materias primas", "Capacidade por receita com base no saldo de materia prima.")}
    <section class="network-card">
      ${table(["Unidade", "Produto", "Pode produzir", "Limitante", "Materias primas"], summary.productionCapacity.map((row) => [
        escapeHtml(row.unit || row.tradeName || row.tenantCode || "-"),
        escapeHtml(row.product || row.description || "-"),
        amount(row.canProduce || row.quantity || 0),
        escapeHtml(row.limitingItem || "-"),
        escapeHtml(Array.isArray(row.rawMaterials) ? row.rawMaterials.join(", ") : (row.rawMaterials || "-"))
      ]))}
    </section>
  </div>`;
}

function statusBadge(ok, warning = false) {
  if (ok) return `<span class="badge ok">OK</span>`;
  return `<span class="badge ${warning ? "warn" : "danger"}">${warning ? "Aviso" : "Pendente"}</span>`;
}

function renderDeployment() {
  const deployment = summary.deployment || {};
  const isolation = summary.databaseIsolation || {};
  const checks = deployment.checks || [];
  const tenantRows = isolation.expectedTenants || [];
  return `<div class="network-module compact">
    ${moduleTitle("Implantacao e banco definitivo", "Conferencia para provedor pago, PostgreSQL e isolamento real por unidade.")}
    <div class="network-grid four">
      ${kpi("Modo atual", escapeHtml(isolation.mode || deployment.mode || "-"))}
      ${kpi("PostgreSQL", isolation.postgresActive ? "Ativo" : "Nao ativo")}
      ${kpi("Isolamento", isolation.ready ? "Pronto" : "Conferir")}
      ${kpi("Unidades", amount(tenantRows.length))}
    </div>
    ${isolation.warning ? `<section class="network-card"><p><strong>Atencao:</strong> ${escapeHtml(isolation.warning)}</p></section>` : ""}
    <section class="network-card">
      <h2>Checklist de producao</h2>
      ${table(["Item", "Status", "Orientacao"], checks.map((check) => [
        escapeHtml(check.label || check.id || "-"),
        statusBadge(check.ok, check.level === "warning"),
        escapeHtml(check.message || "")
      ]), "Nenhuma checagem retornada pelo servidor.")}
    </section>
    <section class="network-card">
      <h2>Isolamento por unidade</h2>
      ${table(["Unidade", "Armazenamento", "Base separada", "Status"], tenantRows.map((tenant) => [
        `<strong>${escapeHtml(tenant.unit || tenant.tenantCode || "-")}</strong><br><small>${escapeHtml(tenant.tenantCode || "")}</small>`,
        escapeHtml(tenant.storage || "-"),
        escapeHtml(tenant.schema || tenant.file || "-"),
        statusBadge(tenant.exists)
      ]), "Nenhuma unidade cadastrada na Central.")}
    </section>
    ${(isolation.orphanSchemas || []).length ? `<section class="network-card">
      <h2>Schemas sem unidade ativa</h2>
      ${table(["Schema"], isolation.orphanSchemas.map((schema) => [escapeHtml(schema)]))}
    </section>` : ""}
  </div>`;
}

function renderReports() {
  const byUnit = groupedSales((sale) => sale.unit || sale.tradeName || sale.tenantCode);
  const byCustomer = groupedSales((sale) => sale.customer || sale.client || "Consumidor Final").slice(0, 20);
  const byChannel = groupedSales((sale) => saleChannelLabel(sale));
  const bySeller = groupedSales((sale) => sale.seller || sale.operator || "Sem vendedor");
  const fiscalPending = (summary.units || []).reduce((sum, unit) => sum + Number(unit.fiscalPending || 0), 0);
  const fiscalRows = summary.fiscalSettings || [];
  const manualDrops = summary.manualStockDrops || [];
  const financeOpen = (summary.finance || []).map((row) => [
    escapeHtml(row.unit || row.tradeName || row.tenantCode || "-"),
    money(row.receivableOpen || row.receivables || 0),
    money(row.payableOpen || row.payables || 0),
    money(row.franchiseOpen || row.open || 0)
  ]);
  return `<div class="network-module compact">
    ${moduleTitle("Relatorios da Central", "Visao consolidada para saber quanto cada loja vendeu, para quem vendeu e quais pontos precisam de acao.")}
    <section id="central-reports-dashboard"></section>
    <details class="cr-existing"><summary>Demais relatórios e indicadores gerais — todo o histórico</summary><p>As informações abaixo foram preservadas. Os filtros de período acima aplicam-se ao painel de vendas.</p>
    <div class="network-grid four">
      ${kpi("Vendas da rede", money((summary.totals || {}).salesTotal || 0), `${amount((summary.totals || {}).salesCount || 0)} venda(s)`)}
      ${kpi("Estoque baixo", amount((summary.lowStockItems || []).length), "itens nas unidades")}
      ${kpi("Fiscal pendente", amount(fiscalPending), "documentos")}
      ${kpi("Clientes rastreados", amount((summary.customerConsumption || []).length), "com historico")}
    </div>
    <section class="network-card">
      <h2>Vendas por unidade</h2>
      ${table(["Unidade", "Vendas", "Total"], byUnit.map((row) => [escapeHtml(row.key), amount(row.count), money(row.total)]))}
    </section>
    <section class="network-card">
      <h2>Vendas por canal</h2>
      ${table(["Canal", "Vendas", "Total"], byChannel.map((row) => [escapeHtml(row.key), amount(row.count), money(row.total)]))}
    </section>
    <section class="network-card">
      <h2>Vendas por vendedor</h2>
      ${table(["Vendedor", "Vendas", "Total"], bySeller.map((row) => [escapeHtml(row.key), amount(row.count), money(row.total)]))}
    </section>
    <section class="network-card">
      <h2>Quem comprou</h2>
      ${table(["Cliente", "Compras", "Total"], byCustomer.map((row) => [escapeHtml(row.key), amount(row.count), money(row.total)]))}
    </section>
    <section class="network-card">
      <h2>Financeiro por unidade</h2>
      ${table(["Unidade", "A receber", "A pagar", "Taxas abertas"], financeOpen)}
    </section>
    <section class="network-card">
      <h2>Configuracao fiscal e impressao por loja</h2>
      ${table(["Unidade", "PDV imprime", "DANFE lojista", "Ambiente", "Serie", "Fila fiscal"], fiscalRows.map((row) => [
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(row.pdvPrintMode || "Ambos"),
        row.lojistaDanfeEnabled ? "Sim" : "Nao",
        escapeHtml(row.fiscalEnvironment || "-"),
        escapeHtml(row.nfeSerie || "1"),
        `${amount(row.fiscalQueueTotal || 0)}<br><small>${amount(row.fiscalPending || 0)} pendente(s)</small>`
      ]), "Nenhuma configuracao fiscal localizada.")}
    </section>
    <section class="network-card">
      <h2>Baixas manuais das lojas</h2>
      ${table(["Unidade", "Data", "Produto", "Qtd.", "Usuario", "Justificativa"], manualDrops.map((row) => [
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(String(row.createdAt || row.date || "").slice(0, 16).replace("T", " ") || "-"),
        escapeHtml(row.product || "-"),
        amount(row.qty || 0),
        escapeHtml(row.user || "-"),
        escapeHtml(row.history || "-")
      ]), "Nenhuma baixa manual registrada.")}
    </section>
    <section class="network-card">
      <h2>Estoque que precisa de remessa QR</h2>
      ${table(["Unidade", "Produto", "Atual", "Minimo", "Sugerido"], (summary.lowStockItems || []).map((row) => [
        escapeHtml(row.unit || row.tenantCode || "-"),
        escapeHtml(row.product || row.description || "-"),
        amount(row.stock || 0),
        amount(row.minStock || 0),
        amount(row.suggested || 0)
      ]), "Nenhum produto abaixo do minimo.")}
    </section>
  </details></div>`;
}

function bindRender() {
  if(byId("central-reports-dashboard")&&window.CentralReportsDashboard)window.CentralReportsDashboard.mount(byId("central-reports-dashboard"),{api});
  document.querySelectorAll('[data-customer-view]').forEach(button=>button.onclick=()=>{customerCrmView=button.dataset.customerView;render();});
  if(byId('customer-web-leads'))StoreLeadsPanel.mount(byId('customer-web-leads'),api).catch(error=>{const panel=byId('customer-web-leads');if(panel)panel.textContent=error.message;});
  if(byId('customer-sales-panel'))CustomerSalesPanel.mount(byId('customer-sales-panel'),api).catch(error=>{const panel=byId('customer-sales-panel');if(panel)panel.textContent=error.message;});
  if(byId("customer-campaign-panel"))CustomerCampaignPanel.mount(byId("customer-campaign-panel"),api).catch(error=>{const panel=byId("customer-campaign-panel");if(panel)panel.textContent=error.message;});
  if(byId("network-sales-reports")&&window.CashReportsPanel)window.CashReportsPanel.mount(byId("network-sales-reports"),{api,network:true});
  if(window.CentralAdministration)window.CentralAdministration.bind({api,onFranchiseSaved:async()=>{summary=normalizeSummary(await api("/api/network/summary"));}});
  if(byId("central-company-profile")&&window.CompanyProfile)window.CompanyProfile.mount(byId("central-company-profile"),{api,endpoint:"/api/provider/company-profile"});
  const fiscalUnit=byId('fiscal-cancel-unit');
  if(fiscalUnit&&window.FiscalCancellationPanel){const load=()=>{if(fiscalUnit.value)window.FiscalCancellationPanel.mount(byId('fiscal-cancellation-panel'),{api,tenantCode:fiscalUnit.value});};fiscalUnit.addEventListener('change',load);load();}
  const unitSelect = byId("terminal-unit");
  if (unitSelect && window.PdvTerminalSettings) {
    const loadTerminals = () => { if (unitSelect.value) window.PdvTerminalSettings.mount(byId("pdv-terminal-settings"), { api, tenantCode: unitSelect.value }); };
    unitSelect.addEventListener("change", loadTerminals);
    loadTerminals();
  }
  byId("logout").addEventListener("click", async () => {
    await api("/api/provider/auth/logout", { method: "POST" }).catch(() => {});
    sessionId = "";
    sessionStorage.removeItem("tortela-central-session");
    sessionStorage.removeItem("tortela-rede-session");
    renderLogin();
  });
  byId("refresh").addEventListener("click", boot);
  bindNetworkStockFilters();
  if(byId('network-product-catalog'))NetworkProductCatalog.mount(byId('network-product-catalog'),{api});
  document.querySelectorAll("[data-network-module]").forEach((button) => button.addEventListener("click", () => {
    currentModule = button.dataset.networkModule;
    sessionStorage.setItem("tortela-central-module", currentModule);
    render();
  }));
  document.querySelectorAll(".copy-registration").forEach((button) => button.addEventListener("click", async () => {
    try {
      await copyText(button.dataset.link);
      button.textContent = "Link copiado";
    } catch {
      alert(`Nao foi possivel copiar automaticamente. Link: ${button.dataset.link}`);
    }
  }));
  const promotionForm = byId("promotion-form");
  if (promotionForm) promotionForm.addEventListener("submit", submitPromotion);
  const priceTableForm = byId("price-table-form");
  if (priceTableForm) priceTableForm.addEventListener("submit", submitPriceTable);
  const shipmentQrForm = byId("shipment-qr-form");
  if (shipmentQrForm) shipmentQrForm.addEventListener("submit", generateShipmentQr);
  document.querySelectorAll("[data-license-counter]").forEach((button) => button.addEventListener("click", () => generateLicenseCounter(button.dataset.licenseCounter, button.dataset.days)));
  document.querySelectorAll("[data-license-release]").forEach((button) => button.addEventListener("click", () => releaseLicensePaid(button.dataset.licenseRelease, button.dataset.days)));
  document.querySelectorAll("[data-license-expire]").forEach((button) => button.addEventListener("click", () => expireLicenseNow(button.dataset.licenseExpire)));
  document.querySelectorAll("[data-tenant-status]").forEach((button) => button.addEventListener("click", () => updateTenantStatus(button.dataset.tenantStatus, button.dataset.status)));
  document.querySelectorAll("[data-clear-sessions]").forEach((button) => button.addEventListener("click", () => clearTenantSessions(button.dataset.clearSessions)));
  document.querySelectorAll("[data-approve-request]").forEach((button) => button.addEventListener("click", () => decideApproval(button.dataset.approveRequest, "approved")));
  document.querySelectorAll("[data-reject-request]").forEach((button) => button.addEventListener("click", () => decideApproval(button.dataset.rejectRequest, "rejected")));
  const whatsappSettingsForm = byId("whatsapp-settings-form");
  if (whatsappSettingsForm) whatsappSettingsForm.addEventListener("submit", saveWhatsappSettings);
  const generateRoyalties = byId("generate-royalties");
  if (generateRoyalties) generateRoyalties.addEventListener("click", generateRoyaltiesForMonth);
}

async function decideApproval(key, decision) {
  const [tenantCode, requestId] = String(key || "").split(":");
  const note = prompt(decision === "approved" ? "Observação da autorização (opcional):" : "Motivo da negativa:");
  if (note === null) return;
  try {
    await api("/api/network/approvals/decide", {
      method: "POST",
      body: JSON.stringify({ tenantCode, requestId: Number(requestId), decision, note })
    });
    alert(decision === "approved" ? "Solicitacao autorizada e aplicada." : "Solicitacao negada.");
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function saveWhatsappSettings(event) {
  event.preventDefault();
  try {
    await api("/api/network/whatsapp/settings", {
      method: "POST",
      body: JSON.stringify({
        accountName: byId("whatsapp-account-name").value,
        phone: byId("whatsapp-phone").value,
        groupInviteUrl: byId("whatsapp-group-url").value,
        groupId: byId("whatsapp-group-id").value,
        integrationMode: byId("whatsapp-integration-mode").value,
        apiUrl: byId("whatsapp-api-url").value,
        apiToken: byId("whatsapp-api-token").value
      })
    });
    alert("WhatsApp da Central salvo.");
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

async function generateRoyaltiesForMonth() {
  const month = new Date().toISOString().slice(0, 7);
  try {
    const result = await api("/api/network/royalties/generate", {
      method: "POST",
      body: JSON.stringify({ month })
    });
    alert(`Royalties gerados: ${amount(result.created || 0)} cobranca(s), total ${money(result.total || 0)}.`);
    await boot();
  } catch (error) {
    alert(error.message);
  }
}

boot();
