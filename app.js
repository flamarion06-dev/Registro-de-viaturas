import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore, collection, getDocs, addDoc, updateDoc, deleteDoc, doc, getDoc, setDoc, query, orderBy } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyClZRBF-7f_Kz8o4luHMFCBJ8qPqL5AOh8",
  authDomain: "registro-de-viaturas.firebaseapp.com",
  projectId: "registro-de-viaturas",
  storageBucket: "registro-de-viaturas.firebasestorage.app",
  messagingSenderId: "299781410108",
  appId: "1:299781410108:web:039c945321ac41a86ca239",
  measurementId: "G-GQHDP42MQ9"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

class DBService {
    static colFrota = collection(db, "frota");
    static colRua = collection(db, "rua");
    static colHistorico = collection(db, "historico");

    static async getFrota() {
        const snap = await getDocs(this.colFrota);
        return snap.docs.map(d => ({ ...d.data(), id: d.id }));
    }

    static async adicionarViaturaFrota(placa, modelo, tipo, kmAtual) {
        placa = placa.toUpperCase().trim();
        const frota = await this.getFrota();
        if (frota.find(f => f.placa === placa)) throw new Error('Esta placa jÃ¡ estÃ¡ cadastrada na frota!');

        await setDoc(doc(this.colFrota, placa), {
            placa, modelo: modelo.trim(), tipo: tipo.trim(), kmAtual: parseFloat(kmAtual), cadastradoEm: new Date().toISOString()
        });
        return { placa, modelo, tipo, kmAtual };
    }

    static async removerViaturaFrota(placa) {
        await deleteDoc(doc(this.colFrota, placa));
    }

    static async editarViaturaFrota(placaOriginal, placa, modelo, tipo, kmAtual) {
        placa = placa.toUpperCase().trim();
        if (placa !== placaOriginal) {
            const frota = await this.getFrota();
            if (frota.find(f => f.placa === placa)) throw new Error('Esta placa jÃ¡ estÃ¡ cadastrada!');
            await deleteDoc(doc(this.colFrota, placaOriginal));
            await setDoc(doc(this.colFrota, placa), { placa, modelo: modelo.trim(), tipo: tipo.trim(), kmAtual: parseFloat(kmAtual), cadastradoEm: new Date().toISOString() });
        } else {
            await updateDoc(doc(this.colFrota, placaOriginal), { modelo: modelo.trim(), tipo: tipo.trim(), kmAtual: parseFloat(kmAtual) });
        }
    }

    static async getViaturasNaRua() {
        const snap = await getDocs(this.colRua);
        return snap.docs.map(d => ({ ...d.data(), id: d.id }));
    }

    static async getHistorico() {
        const q = query(this.colHistorico, orderBy("dataHoraSaida", "desc"));
        const snap = await getDocs(q);
        const data = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        return data.filter(h => h.status !== undefined); // ignora nulls antigos
    }

    static async apagarMovimentacao(id) {
        await deleteDoc(doc(this.colHistorico, id));
        try { await deleteDoc(doc(this.colRua, id)); } catch(e){}
    }

    static async registrarSaida({ placa, condutor, matricula, destino, motivo, kmSaida }) {
        const id = Date.now().toString();
        const dataHora = new Date().toISOString();
        placa = placa.toUpperCase();
        
        const viagem = {
            custom_id: id, placa, condutorSaida: condutor, matriculaSaida: matricula, destino, motivo,
            kmSaida: parseFloat(kmSaida), dataHoraSaida: dataHora,
            dataHoraRetorno: null, kmRetorno: null, condutorRetorno: null, matriculaRetorno: null,
            status: 'NA RUA', condutor: condutor, matricula: matricula, dataHora: dataHora 
        };

        const rua = await this.getViaturasNaRua();
        if (rua.find(v => v.placa === placa)) throw new Error('Esta viatura jÃ¡ consta como fora da unidade!');

        await setDoc(doc(this.colRua, id), viagem);
        await setDoc(doc(this.colHistorico, id), viagem);
        return viagem;
    }

    static async editarMovimentacao(id, dados) {
        await updateDoc(doc(this.colHistorico, id), dados);
        try {
           const rSnap = await getDoc(doc(this.colRua, id));
           if(rSnap.exists()) {
               await updateDoc(doc(this.colRua, id), {
                   ...dados, condutor: dados.condutorSaida || rSnap.data().condutor
               });
           }
        } catch(e) {}
    }

    static async registrarRetorno({ placa, condutorRetorno, matriculaRetorno, kmRetorno }) {
        const rua = await this.getViaturasNaRua();
        const viagemRua = rua.find(v => v.placa === placa);
        if (!viagemRua) throw new Error('Viatura nÃ£o encontrada na rua!');

        if (parseFloat(kmRetorno) < viagemRua.kmSaida) {
            throw new Error(`A quilometragem de retorno (${kmRetorno}) nÃ£o pode ser menor que a de saÃ­da (${viagemRua.kmSaida})`);
        }

        const frotaSnap = await getDoc(doc(this.colFrota, placa));
        if (frotaSnap.exists()) {
            await updateDoc(doc(this.colFrota, placa), { kmAtual: parseFloat(kmRetorno) });
        }

        const id = viagemRua.id || viagemRua.custom_id;
        if(id) { await deleteDoc(doc(this.colRua, id)); }

        const updateData = {
            condutorRetorno, matriculaRetorno, kmRetorno: parseFloat(kmRetorno),
            kmRodados: parseFloat(kmRetorno) - viagemRua.kmSaida,
            dataHoraRetorno: new Date().toISOString(),
            status: "FINALIZADA"
        };
        if(id) { await updateDoc(doc(this.colHistorico, id), updateData); }
    }
}

/**
 * LÃ³gica da Interface (Frontend)
 */
document.addEventListener('DOMContentLoaded', async () => {

    const formatDateStr = (isoString) => {
        if (!isoString) return '--';
        const d = new Date(isoString);
        return d.toLocaleDateString('pt-BR', {day: '2-digit', month:'2-digit', year:'2-digit'}) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    };

    const isToday = (isoString) => {
        if(!isoString) return false;
        const d = new Date(isoString);
        const today = new Date();
        return d.getDate() === today.getDate() &&
               d.getMonth() === today.getMonth() &&
               d.getFullYear() === today.getFullYear();
    };

    // UI Elements
    const elements = {
        btnSaida: document.getElementById('btn-saida'),
        btnRetorno: document.getElementById('btn-retorno'),
        modalSaida: document.getElementById('modal-saida'),
        modalRetorno: document.getElementById('modal-retorno'),
        closeSaida: document.getElementById('close-saida'),
        closeRetorno: document.getElementById('close-retorno'),
        cancelSaida: document.getElementById('cancel-saida'),
        cancelRetorno: document.getElementById('cancel-retorno'),
        formSaida: document.getElementById('form-saida'),
        formRetorno: document.getElementById('form-retorno'),
        
        // Frota Modal Elements
        btnFrota: document.getElementById('btn-nova-viatura'),
        modalFrota: document.getElementById('modal-frota'),
        closeFrota: document.getElementById('close-frota'),
        cancelFrota: document.getElementById('cancel-frota'),
        formFrota: document.getElementById('form-frota'),

        // HistÃ³rico Modal Elements
        modalEditarHistorico: document.getElementById('modal-editar-historico'),
        closeEditarHistorico: document.getElementById('close-editar-historico'),
        cancelEditarHistorico: document.getElementById('cancel-editar-historico'),
        formEditarHistorico: document.getElementById('form-editar-historico'),

        // Lists & Grids
        listaMista: document.getElementById('lista-mista'),
        listaHistorico: document.getElementById('lista-historico'),
        listaFrota: document.getElementById('lista-frota'),
        countFrota: document.getElementById('count-frota'),
        
        // Selects
        selectSaidaPlaca: document.getElementById('saida-placa'),
        inputSaidaKm: document.getElementById('saida-km'),
        selectRetornoPlaca: document.getElementById('retorno-placa'),
        retornoInfos: document.getElementById('retorno-infos'),
        infoCondutor: document.getElementById('info-condutor'),
        infoKm: document.getElementById('info-km'),
        infoHora: document.getElementById('info-hora'),
        
        // Nav Elements
        navItems: document.querySelectorAll('.nav-item'),
        views: document.querySelectorAll('.view'),
        
        // Search & Export
        searchInput: document.getElementById('search-historico'),
        btnExportExcel: document.getElementById('btn-export-excel'),

        // Stats
        statCountTotal: document.getElementById('stat-count-total'),
        statCountPatio: document.getElementById('stat-count-patio'),
        statCountRua: document.getElementById('stat-count-rua'),
        statCountHoje: document.getElementById('stat-count-hoje')
    };

    // ---- NAVIGATION LOGIC ----
    elements.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            elements.navItems.forEach(nav => nav.classList.remove('active'));
            elements.views.forEach(view => {
                view.classList.remove('active');
                view.classList.add('hidden');
            });

            item.classList.add('active');
            const targetId = item.getAttribute('data-target');
            const targetView = document.getElementById(targetId);
            targetView.classList.remove('hidden');
            targetView.classList.add('active');
            
            atualizarDashboard();
        });
    });

    window.deletarViaturaFrota = async (placa) => {
        const senha = prompt(`Acesso Restrito: Excluir a viatura permanente ${placa} da sua frota.\n\nDigite a senha de autorizaÃ§Ã£o:`);
        if (senha === null) return; // Cancelou
        
        if (senha === "123456") {
            await DBService.removerViaturaFrota(placa);
            atualizarDashboard();
        } else {
            alert("Senha incorreta! OperaÃ§Ã£o cancelada.");
        }
    };

    window.deletarMovimentacao = async (id) => {
        const senha = prompt(`Acesso Restrito: Apagar definitivamente este registro.\n\nDigite a senha de autorizaÃ§Ã£o:`);
        if (senha === null) return; // Cancelou
        
        if (senha === "123456") {
            await DBService.apagarMovimentacao(id);
            atualizarDashboard();
        } else {
            alert("Senha incorreta! OperaÃ§Ã£o cancelada.");
        }
    };

    window.imprimirQRCodeViatura = async (placa) => {
        const frota = await DBService.getFrota();
        const v = frota.find(f => f.placa === placa);
        if (!v) return;

        document.getElementById('print-placa').textContent = v.placa;
        document.getElementById('print-modelo').textContent = v.modelo;
        
        const qrContainer = document.getElementById('print-qrcode');
        qrContainer.innerHTML = '';
        
        // Remove query parameters from the current URL to build the base URL
        const currentUrl = new URL(window.location.href);
        currentUrl.search = ''; 
        const baseUrl = currentUrl.toString();
        const urlFormated = `${baseUrl}?placa=${v.placa}`;

        new QRCode(qrContainer, {
            text: urlFormated,
            width: 300,
            height: 300,
            colorDark : "#000000",
            colorLight : "#ffffff",
            correctLevel : QRCode.CorrectLevel.H
        });

        // Exibe area, imprime, esconde area
        const printArea = document.getElementById('print-area');
        printArea.classList.remove('hidden');
        setTimeout(() => {
            window.print();
            printArea.classList.add('hidden');
        }, 500);
    };

    // ---- ATUALIZAÃ‡ÃƒO DE DADOS ----
    const atualizarDashboard = async () => {
        const naRua = await DBService.getViaturasNaRua();
        const historico = await DBService.getHistorico();
        const frota = await DBService.getFrota();

        elements.statCountTotal.textContent = frota.length;
        elements.statCountRua.textContent = naRua.length;
        elements.statCountPatio.textContent = frota.length - naRua.length;

        const movsHoje = historico.filter(h => isToday(h.dataHora)).length;
        elements.statCountHoje.textContent = movsHoje;

        elements.countFrota.textContent = frota.length;
        if (frota.length === 0) {
            elements.listaFrota.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1; padding: 40px; text-align:center;">Sua frota estÃ¡ vazia. Cadastre a primeira viatura ali em cima.</div>`;
            elements.listaMista.innerHTML = `<li class="empty-state">Nenhuma viatura cadastrada.</li>`;
        } else {
            elements.listaFrota.innerHTML = frota.map(v => {
                const isRua = naRua.find(r => r.placa === v.placa) !== undefined;
                const statusHtml = isRua 
                    ? `<span class="car-pill" style="background-color:rgba(239, 68, 68, 0.15); color:var(--danger);">Em ServiÃ§o</span>` 
                    : `<span class="car-pill">No PÃ¡tio</span>`;

                return `
                <div class="car-card">
                    <div class="car-header">
                        <div class="car-header-left">
                            <div class="car-icon-box">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M5 11v-4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"></path></svg>
                            </div>
                            <div class="car-info">
                                <span class="car-plate">${v.placa}</span>
                                <span class="car-model">${v.modelo}</span>
                            </div>
                        </div>
                        
                        <div class="kebab-menu" tabindex="0">
                            <button class="kebab-btn">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="6" r="1.5"></circle><circle cx="12" cy="12" r="1.5"></circle><circle cx="12" cy="18" r="1.5"></circle></svg>
                            </button>
                            <div class="kebab-dropdown">
                                <button class="kebab-item" onclick="imprimirQRCodeViatura('${v.placa}')">Imprimir QR Code</button>
                                <button class="kebab-item" onclick="abrirEditarViatura('${v.placa}')">Editar Viatura</button>
                                <button class="kebab-item danger" onclick="deletarViaturaFrota('${v.placa}')">Excluir</button>
                            </div>
                        </div>
                    </div>
                    
                    <div class="car-badges">
                        ${statusHtml}
                        <span class="car-pill">${v.tipo}</span>
                        <span class="car-pill">${v.kmAtual} km</span>
                    </div>
                </div>
                `;
            }).join('');

            // Render Mixed List
            elements.listaMista.innerHTML = frota.map(v => {
                const viaturaNaRua = naRua.find(r => r.placa === v.placa);
                if (viaturaNaRua) {
                    return `
                        <li>
                            <div style="display:flex; align-items:center; gap:16px;">
                                <div class="stat-icon-box stat-icon-red">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                                </div>
                                <div class="viatura-info">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <span class="viatura-placa">${v.placa}</span>
                                        <span class="badge-red">Em ServiÃ§o</span>
                                    </div>
                                    <span class="viatura-detalhes" style="color: var(--text-main); font-weight: 500;">
                                        Destino: ${viaturaNaRua.destino} | ${viaturaNaRua.condutor}
                                    </span>
                                </div>
                            </div>
                            <div class="viatura-status" style="align-items: flex-end;">
                                <button class="btn btn-outline" style="padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; border-color: var(--danger); color: var(--danger);" onclick="deletarMovimentacao('${viaturaNaRua.id}')">Excluir SaÃ­da</button>
                            </div>
                        </li>
                    `;
                } else {
                    return `
                        <li>
                            <div style="display:flex; align-items:center; gap:16px;">
                                <div class="stat-icon-box stat-icon-green">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M5 11v-4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"></path></svg>
                                </div>
                                <div class="viatura-info">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <span class="viatura-placa">${v.placa}</span>
                                        <span class="badge-gray">No PÃ¡tio</span>
                                    </div>
                                    <span class="viatura-detalhes">${v.modelo} â€¢ ${v.tipo}</span>
                                </div>
                            </div>
                        </li>
                    `;
                }
            }).join('');
        }

        // LÃ³gica de HistÃ³rico via Tabela Otimizada
        const validHistorico = historico.filter(h => h.status !== undefined); // ignora lixo da versao antigona

        if (validHistorico.length === 0) {
            elements.listaHistorico.innerHTML = `<tr><td colspan="9" class="empty-state" style="text-align:center; padding: 20px;">Nenhuma movimentaÃ§Ã£o para exibir.</td></tr>`;
        } else {
            elements.listaHistorico.innerHTML = validHistorico.slice(0, 200).map(h => {
                const isFinal = h.status === 'FINALIZADA';
                
                let driver1 = (h.condutorSaida || '').trim();
                let driver2 = isFinal ? (h.condutorRetorno || '').trim() : '';
                let motoristaHTML = driver1;
                
                // Se finalizou e os nomes forem diferentes, revela ambos para preservar o histÃ³rico visual
                if (isFinal && driver2 && driver2.toLowerCase() !== driver1.toLowerCase()) {
                    motoristaHTML = `
                        <div style="display:inline-flex; flex-direction:column; gap:4px;">
                            <span><strong style="color:var(--text-muted); font-size:0.75rem;">SaÃ­da:</strong> ${driver1}</span>
                            <span><strong style="color:var(--text-muted); font-size:0.75rem;">Retorno:</strong> ${driver2}</span>
                        </div>
                    `;
                }

                return `
                    <tr class="history-tr">
                        <td class="history-td" style="font-weight:600; color:var(--text-main);">${h.placa}</td>
                        <td class="history-td">${motoristaHTML}</td>
                        <td class="history-td">${h.destino}</td>
                        <td class="history-td">${formatDateStr(h.dataHoraSaida)}</td>
                        <td class="history-td" style="color: ${isFinal ? "var(--text-main)" : "var(--text-muted)"}">${isFinal ? formatDateStr(h.dataHoraRetorno) : "--"}</td>
                        <td class="history-td">${h.kmSaida}</td>
                        <td class="history-td" style="color: ${isFinal ? "var(--text-main)" : "var(--text-muted)"}">${isFinal ? h.kmRetorno : "--"}</td>
                        <td class="history-td">
                            <span class="badge-status ${isFinal ? 'badge-final' : 'badge-open'}">${isFinal ? 'Finalizada' : 'Na rua'}</span>
                        </td>
                        <td class="history-td" style="text-align: right;">
                            <div class="kebab-menu" tabindex="0" style="display: inline-block;">
                                <button class="kebab-btn">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="6" r="1.5"></circle><circle cx="12" cy="12" r="1.5"></circle><circle cx="12" cy="18" r="1.5"></circle></svg>
                                </button>
                                <div class="kebab-dropdown">
                                    <button class="kebab-item" onclick="abrirEditarHistorico('${h.id}')">Editar HistÃ³rico</button>
                                    <button class="kebab-item danger" onclick="deletarMovimentacao('${h.id}')">Excluir</button>
                                </div>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    };

    const openModal = (modalElement) => modalElement.classList.remove('hidden');
    const closeModal = (modalElement) => modalElement.classList.add('hidden');

    // M. Frota
    elements.btnFrota.addEventListener('click', () => {
        elements.formFrota.reset();
        document.getElementById('frota-original-placa').value = "";
        document.getElementById('modal-frota-title').textContent = "Cadastrar Nova Viatura";
        openModal(elements.modalFrota);
        setTimeout(() => document.getElementById('frota-placa').focus(), 100);
    });
    elements.closeFrota.addEventListener('click', () => closeModal(elements.modalFrota));
    elements.cancelFrota.addEventListener('click', () => closeModal(elements.modalFrota));

    elements.formFrota.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const placaOriginal = document.getElementById('frota-original-placa').value;
            const placa = document.getElementById('frota-placa').value;
            const modelo = document.getElementById('frota-modelo').value;
            const tipo = document.getElementById('frota-tipo').value;
            const km = document.getElementById('frota-km').value;

            if (placaOriginal) {
                await DBService.editarViaturaFrota(placaOriginal, placa, modelo, tipo, km);
            } else {
                await DBService.adicionarViaturaFrota(placa, modelo, tipo, km);
            }
            closeModal(elements.modalFrota);
            atualizarDashboard();
        } catch (error) {
            alert(error.message);
        }
    });

    window.abrirEditarViatura = async (placa) => {
        const senha = prompt(`Acesso Restrito: Editar a viatura ${placa}.\n\nDigite a senha de autorizaÃ§Ã£o:`);
        if (senha === null) return;
        
        if (senha === "123456") {
            const frota = await DBService.getFrota();
            const v = frota.find(f => f.placa === placa);
            if (!v) return;
            
            document.getElementById('frota-original-placa').value = v.placa;
            document.getElementById('frota-placa').value = v.placa;
            document.getElementById('frota-modelo').value = v.modelo;
            document.getElementById('frota-tipo').value = v.tipo;
            document.getElementById('frota-km').value = v.kmAtual;
            document.getElementById('modal-frota-title').textContent = "Editar Viatura";
            
            elements.modalFrota.classList.remove('hidden');
        } else {
            alert("Senha incorreta! OperaÃ§Ã£o cancelada.");
        }
    };

    window.abrirEditarHistorico = async (id) => {
        const senha = prompt("Acesso Restrito: Editar propriedades gravadas nesta movimentaÃ§Ã£o.\n\nDigite a senha de autorizaÃ§Ã£o:");
        if (senha === null) return;
        
        if (senha === "123456") {
            const historico = await DBService.getHistorico();
            const h = historico.find(x => x.id === id);
            if (!h) return;
            
            document.getElementById('edit-hist-id').value = h.id;
            document.getElementById('edit-hist-placa').value = h.placa;
            document.getElementById('edit-hist-condutor').value = h.condutorSaida;
            document.getElementById('edit-hist-destino').value = h.destino || '';
            document.getElementById('edit-hist-km-saida').value = h.kmSaida || '';
            
            const isFinal = h.status === 'FINALIZADA';
            const condRetEl = document.getElementById('edit-hist-condutor-ret');
            const kmRetEl = document.getElementById('edit-hist-km-ret');
            
            if (isFinal) {
                condRetEl.value = h.condutorRetorno || '';
                kmRetEl.value = h.kmRetorno || '';
                condRetEl.disabled = false;
                kmRetEl.disabled = false;
            } else {
                condRetEl.value = '';
                kmRetEl.value = '';
                condRetEl.disabled = true;
                kmRetEl.disabled = true;
            }
            
            elements.modalEditarHistorico.classList.remove('hidden');
        } else {
            alert("Senha incorreta! OperaÃ§Ã£o cancelada.");
        }
    };
    
    elements.closeEditarHistorico.addEventListener('click', () => closeModal(elements.modalEditarHistorico));
    elements.cancelEditarHistorico.addEventListener('click', () => closeModal(elements.modalEditarHistorico));

    elements.formEditarHistorico.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const id = document.getElementById('edit-hist-id').value;
            const condRetEl = document.getElementById('edit-hist-condutor-ret');
            const kmRetEl = document.getElementById('edit-hist-km-ret');
            
            const dados = {
                condutorSaida: document.getElementById('edit-hist-condutor').value,
                destino: document.getElementById('edit-hist-destino').value,
                kmSaida: parseFloat(document.getElementById('edit-hist-km-saida').value)
            };
            
            if (!condRetEl.disabled) {
                dados.condutorRetorno = condRetEl.value;
            }
            if (!kmRetEl.disabled && kmRetEl.value !== '') {
                dados.kmRetorno = parseFloat(kmRetEl.value);
            }
            
            await DBService.editarMovimentacao(id, dados);
            closeModal(elements.modalEditarHistorico);
            atualizarDashboard();
        } catch(err) {
            alert("Erro ao editar o histÃ³rico: " + err.message);
        }
    });

    // M. Saida
    elements.btnSaida.addEventListener('click', async () => {
        elements.formSaida.reset();
        
        const frota = await DBService.getFrota();
        const naRua = await DBService.getViaturasNaRua();
        const placasNaRua = naRua.map(v => v.placa);
        
        const disponiveis = frota.filter(f => !placasNaRua.includes(f.placa));

        if (frota.length === 0) {
            elements.selectSaidaPlaca.innerHTML = `<option value="">SISTEMA VAZIO: Cadastre primeiro na Frota</option>`;
            elements.selectSaidaPlaca.disabled = true;
        } else if (disponiveis.length === 0) {
            elements.selectSaidaPlaca.innerHTML = `<option value="">Todas estÃ£o na rua!</option>`;
            elements.selectSaidaPlaca.disabled = true;
        } else {
            elements.selectSaidaPlaca.disabled = false;
            elements.selectSaidaPlaca.innerHTML = disponiveis.map(v => `<option value="${v.placa}">${v.placa} - ${v.modelo}</option>`).join('');
                
            elements.inputSaidaKm.value = '';
        }

        openModal(elements.modalSaida);
    });
    
    // (A funÃ§Ã£o de auto-preenchimento foi removida a pedido do usuÃ¡rio)

    elements.closeSaida.addEventListener('click', () => closeModal(elements.modalSaida));
    elements.cancelSaida.addEventListener('click', () => closeModal(elements.modalSaida));

    // M. Retorno
    elements.btnRetorno.addEventListener('click', async () => {
        elements.formRetorno.reset();
        elements.retornoInfos.classList.add('hidden');
        
        const naRua = await DBService.getViaturasNaRua();
        if (naRua.length === 0) {
            elements.selectRetornoPlaca.innerHTML = `<option value="">Nenhuma viatura na rua</option>`;
            elements.selectRetornoPlaca.disabled = true;
        } else {
            elements.selectRetornoPlaca.innerHTML = `<option value="" disabled selected>Selecione a viatura</option>` + 
                naRua.map(v => `<option value="${v.placa}">${v.placa} - ${v.condutor}</option>`).join('');
            elements.selectRetornoPlaca.disabled = false;
        }

        openModal(elements.modalRetorno);
    });

    elements.closeRetorno.addEventListener('click', () => closeModal(elements.modalRetorno));
    elements.cancelRetorno.addEventListener('click', () => closeModal(elements.modalRetorno));

    elements.selectRetornoPlaca.addEventListener('change', async (e) => {
        const placa = e.target.value;
        const naRua = await DBService.getViaturasNaRua();
        const viatura = naRua.find(v => v.placa === placa);

        if (viatura) {
            elements.infoCondutor.textContent = viatura.condutor + ' (' + viatura.matricula + ')';
            elements.infoKm.textContent = viatura.kmSaida;
            elements.infoHora.textContent = formatDateStr(viatura.dataHora);
            document.getElementById('retorno-nome').value = viatura.condutor;
            document.getElementById('retorno-matricula').value = viatura.matricula;
            elements.retornoInfos.classList.remove('hidden');
        } else {
            elements.retornoInfos.classList.add('hidden');
            document.getElementById('retorno-nome').value = '';
            document.getElementById('retorno-matricula').value = '';
        }
    });

    // ---- FORM SUBMISSIONS ----
    elements.formSaida.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            await DBService.registrarSaida({
                placa: elements.selectSaidaPlaca.value,
                condutor: document.getElementById('saida-nome').value,
                matricula: document.getElementById('saida-matricula').value,
                destino: document.getElementById('saida-destino').value,
                motivo: "",
                kmSaida: elements.inputSaidaKm.value
            });
            closeModal(elements.modalSaida);
            atualizarDashboard();
        } catch (error) {
            alert("Erro: " + error.message);
        }
    });

    elements.formRetorno.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            await DBService.registrarRetorno({
                placa: elements.selectRetornoPlaca.value,
                condutorRetorno: document.getElementById('retorno-nome').value,
                matriculaRetorno: document.getElementById('retorno-matricula').value,
                kmRetorno: document.getElementById('retorno-km').value
            });
            closeModal(elements.modalRetorno);
            atualizarDashboard();
        } catch (error) {
            alert("Erro: " + error.message);
        }
    });

    // Search Logic
    if(elements.searchInput) {
        elements.searchInput.addEventListener('keyup', (e) => {
            const query = e.target.value.toLowerCase();
            const rows = elements.listaHistorico.querySelectorAll('.history-tr');
            rows.forEach(row => {
                const text = row.innerText.toLowerCase();
                row.style.display = text.includes(query) ? '' : 'none';
            });
        });
    }

    // Export Logic
    if (elements.btnExportExcel) {
        elements.btnExportExcel.addEventListener('click', async () => {
            const historico = await DBService.getHistorico();
            if (historico.length === 0) {
                alert("Nenhum histÃ³rico para exportar.");
                return;
            }

            const header = ["ID", "Placa", "Motorista SaÃ­da", "MatrÃ­cula SaÃ­da", "Motorista Retorno", "MatrÃ­cula Retorno", "Destino", "KM SaÃ­da", "KM Retorno", "Data/Hora SaÃ­da", "Data/Hora Retorno", "Status"].join(";");
            
            const rows = historico.map(h => {
                return [
                    h.id,
                    h.placa,
                    h.condutorSaida,
                    h.matriculaSaida,
                    h.condutorRetorno || "",
                    h.matriculaRetorno || "",
                    h.destino,
                    h.kmSaida,
                    h.kmRetorno || "",
                    h.dataHoraSaida ? new Date(h.dataHoraSaida).toLocaleString('pt-BR') : "",
                    h.dataHoraRetorno ? new Date(h.dataHoraRetorno).toLocaleString('pt-BR') : "",
                    h.status
                ].map(item => `"${String(item).replace(/"/g, '""')}"`).join(";");
            });

            const csvContent = "\uFEFF" + header + "\n" + rows.join("\n");
            
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `historico_viaturas_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        });
    }

    // Initial load
    atualizarDashboard();

    // Check for QR code scan
    setTimeout(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const scannedPlaca = urlParams.get('placa');
        if (scannedPlaca) {
            // Remove parameter from URL to prevent loop
            window.history.replaceState({}, document.title, window.location.pathname);
            
            const placa = scannedPlaca.toUpperCase();
            const frota = await DBService.getFrota();
            const naRua = await DBService.getViaturasNaRua();
            
            const veiculo = frota.find(v => v.placa === placa);
            if(!veiculo) {
                alert(`Viatura desse QR Code (${placa}) nÃ£o foi encontrada na frota.`);
                return;
            }

            const isNaRua = naRua.find(v => v.placa === placa);

            if(isNaRua) {
                // Abrir Retorno
                elements.btnRetorno.click();
                setTimeout(() => {
                    if (elements.selectRetornoPlaca) {
                        elements.selectRetornoPlaca.value = placa;
                        elements.selectRetornoPlaca.dispatchEvent(new Event('change'));
                        document.getElementById('retorno-km').focus();
                    }
                }, 100);
            } else {
                // Abrir Saida
                elements.btnSaida.click();
                setTimeout(() => {
                    if (elements.selectSaidaPlaca) {
                        elements.selectSaidaPlaca.value = placa;
                        document.getElementById('saida-nome').focus();
                    }
                }, 100);
            }
        }
    }, 200);

});

