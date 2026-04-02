import re

with open(r'c:\Users\User\Desktop\VIATURAS\app.js', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Replace DBService entirely
new_dbservice = """import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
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
        if (frota.find(f => f.placa === placa)) throw new Error('Esta placa já está cadastrada na frota!');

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
            if (frota.find(f => f.placa === placa)) throw new Error('Esta placa já está cadastrada!');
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
        return snap.docs.map(d => ({ ...d.data(), id: d.id }));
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
            id, placa, condutorSaida: condutor, matriculaSaida: matricula, destino, motivo,
            kmSaida: parseFloat(kmSaida), dataHoraSaida: dataHora,
            dataHoraRetorno: null, kmRetorno: null, condutorRetorno: null, matriculaRetorno: null,
            status: 'NA RUA', condutor: condutor, matricula: matricula, dataHora: dataHora 
        };

        const rua = await this.getViaturasNaRua();
        if (rua.find(v => v.placa === placa)) throw new Error('Esta viatura já consta como fora da unidade!');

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
        if (!viagemRua) throw new Error('Viatura não encontrada na rua!');

        if (parseFloat(kmRetorno) < viagemRua.kmSaida) {
            throw new Error(`A quilometragem de retorno (${kmRetorno}) não pode ser menor que a de saída (${viagemRua.kmSaida})`);
        }

        const frotaSnap = await getDoc(doc(this.colFrota, placa));
        if (frotaSnap.exists()) {
            await updateDoc(doc(this.colFrota, placa), { kmAtual: parseFloat(kmRetorno) });
        }

        const id = viagemRua.id; 
        await deleteDoc(doc(this.colRua, id));

        const updateData = {
            condutorRetorno, matriculaRetorno, kmRetorno: parseFloat(kmRetorno),
            kmRodados: parseFloat(kmRetorno) - viagemRua.kmSaida,
            dataHoraRetorno: new Date().toISOString(),
            status: "FINALIZADA"
        };
        await updateDoc(doc(this.colHistorico, id), updateData);
    }
}
"""

dbservice_match = re.search(r'class DBService \{.*?\n\}\n', content, re.DOTALL)
if dbservice_match:
    content = content[:dbservice_match.start()] + new_dbservice + content[dbservice_match.end():]
else:
    # Handle the comment lines too
    dbservice_search = re.search(r'\/\*\*\n \* Serviço de Banco de Dados Abstrato \(DBService\).*?^\}\n', content, re.DOTALL | re.MULTILINE)
    if dbservice_search:
        content = content[:dbservice_search.start()] + new_dbservice + content[dbservice_search.end():]

# Ensure we replace all DBService method calls with awaits in the front-end code
# 1. document.addEventListener arrow function
content = content.replace("document.addEventListener('DOMContentLoaded', () => {", "document.addEventListener('DOMContentLoaded', async () => {")

# Delete the old migration code (useless with fresh firebase)
migration_block = re.search(r'// ---- MIGRATION.*?}', content, re.DOTALL)
if migration_block:
    content = content.replace(migration_block.group(0), "")

# 2. window.deletarViaturaFrota
content = content.replace("window.deletarViaturaFrota = (placa)", "window.deletarViaturaFrota = async (placa)")
content = content.replace("DBService.removerViaturaFrota(placa);", "await DBService.removerViaturaFrota(placa);")

# 3. window.deletarMovimentacao
content = content.replace("window.deletarMovimentacao = (id)", "window.deletarMovimentacao = async (id)")
content = content.replace("DBService.apagarMovimentacao(id);", "await DBService.apagarMovimentacao(id);")

# 4. window.imprimirQRCodeViatura
content = content.replace("window.imprimirQRCodeViatura = (placa)", "window.imprimirQRCodeViatura = async (placa)")
content = content.replace("const frota = DBService.getFrota();", "const frota = await DBService.getFrota();")

# 5. atualizarDashboard
content = content.replace("const atualizarDashboard = () => {", "const atualizarDashboard = async () => {")
content = content.replace("const naRua = DBService.getViaturasNaRua();", "const naRua = await DBService.getViaturasNaRua();")
content = content.replace("const historico = DBService.getHistorico();", "const historico = await DBService.getHistorico();")

# We have already replaced 'const frota = DBService.getFrota();' into 'const frota = await DBService.getFrota();' at the general level via regex for safety:
content = re.sub(r'const\s+frota\s*=\s*DBService\.getFrota\(\);', 'const frota = await DBService.getFrota();', content)
content = re.sub(r'let\s+frota\s*=\s*DBService\.getFrota\(\);', 'let frota = await DBService.getFrota();', content)

# 6. M. Frota submit
content = content.replace("elements.formFrota.addEventListener('submit', (e) => {", "elements.formFrota.addEventListener('submit', async (e) => {")
content = content.replace("DBService.editarViaturaFrota(placaOriginal, placa, modelo, tipo, km);", "await DBService.editarViaturaFrota(placaOriginal, placa, modelo, tipo, km);")
content = content.replace("DBService.adicionarViaturaFrota(placa, modelo, tipo, km);", "await DBService.adicionarViaturaFrota(placa, modelo, tipo, km);")

# 7. window.abrirEditarViatura
content = content.replace("window.abrirEditarViatura = (placa)", "window.abrirEditarViatura = async (placa)")

# 8. window.abrirEditarHistorico
content = content.replace("window.abrirEditarHistorico = (id)", "window.abrirEditarHistorico = async (id)")
content = re.sub(r'const\s+historico\s*=\s*DBService\.getHistorico\(\);', 'const historico = await DBService.getHistorico();', content)

# 9. elements.formEditarHistorico submit
content = content.replace("elements.formEditarHistorico.addEventListener('submit', (e) => {", "elements.formEditarHistorico.addEventListener('submit', async (e) => {")
content = content.replace("DBService.editarMovimentacao(id, dados);", "await DBService.editarMovimentacao(id, dados);")

# 10. M. Saida btn click
content = content.replace("elements.btnSaida.addEventListener('click', () => {", "elements.btnSaida.addEventListener('click', async () => {")
content = re.sub(r'const\s+naRua\s*=\s*DBService\.getViaturasNaRua\(\);', 'const naRua = await DBService.getViaturasNaRua();', content)

# 11. M. Retorno btn click
content = content.replace("elements.btnRetorno.addEventListener('click', () => {", "elements.btnRetorno.addEventListener('click', async () => {")

# 12. selectRetornoPlaca change
content = content.replace("elements.selectRetornoPlaca.addEventListener('change', (e) => {", "elements.selectRetornoPlaca.addEventListener('change', async (e) => {")

# 13. formSaida submit
content = content.replace("elements.formSaida.addEventListener('submit', (e) => {", "elements.formSaida.addEventListener('submit', async (e) => {")
content = re.sub(r'DBService\.registrarSaida\(\{', 'await DBService.registrarSaida({', content)

# 14. formRetorno submit
content = content.replace("elements.formRetorno.addEventListener('submit', (e) => {", "elements.formRetorno.addEventListener('submit', async (e) => {")
content = re.sub(r'DBService\.registrarRetorno\(\{', 'await DBService.registrarRetorno({', content)

# 15. export logic
content = content.replace("elements.btnExportExcel.addEventListener('click', () => {", "elements.btnExportExcel.addEventListener('click', async () => {")

# 16. qr scan timeout async
content = content.replace("setTimeout(() => {", "setTimeout(async () => {", 1)  # the first outer setTimeout around line 763

with open(r'c:\Users\User\Desktop\VIATURAS\app.js', 'w', encoding='utf-8') as f:
    f.write(content)
