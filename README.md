# MOS.gg · Laboratório de temporada

Aplicação local em **JavaScript + Vite**, baseada em `MOS-Temporada-e-Economia (1).xlsx`. Não precisa de banco de dados. Os valores iniciais foram extraídos da planilha, sem modificá-la.

## Ajustes de economia e laboratório de ações

Os bônus de nível agora se aplicam **somente a Seguir e Assistir** (incluindo o extra da poção referente a essas duas ações). Raid, missão, EAD, Idle, Taskboard, quests e drop usam prêmios fixos. Isso corrige as moedas da projeção antiga; os valores de moedas do Excel após a evolução de nível não são mais referência válida. Os testes mantêm a comparação de XP/MMR e verificam a regra corrigida separadamente.

A ordem do painel é: **curvas → níveis e metas → ganhos por período → faltas e calendário**. A tabela de tickets mostra, para cada alternativa normal/VIP, unidades, horas equivalentes, unidades por hora farmada e retorno em porcentagem. Exemplo: 10 h de farm e 12 tickets de 15 min retornam 3 h, equivalentes a 30%. Farm soma Live e Idle nos dias ativos. Follow usa inicialmente 1 minuto por ticket como hipótese editável em Regras; não é uma duração confirmada do produto. As quatro opções de compra são alternativas com todo o saldo, não somáveis.

O catálogo de 13 itens inclui nomes, preços de 250/500/1.000/2.500 moedas por grupo, estoque de referência de 999 e vendedor MOS.gg, editáveis em **Loja de emojis & itens**. O estoque exibido é uma referência da loja, não é consumido por drops. Cards de itens e materiais estão compactados.

No Perfil de teste:

- Selecione **Automático pelo XP** ou um nível fixo para testar os bônus; o saldo de XP não é alterado pela escolha.
- Botões **Follow, Live, Missão diária, Drop 1–7 e Idle** pagam recompensas e atualizam contadores e ganhos monitorados no topo. Follow tem limite de 10 e missão diária de 1 por ciclo de ações. Resetar ações libera esses limites; não há bloqueio por data real.
- O **saldo de tempo** começa em 24 h e pode ser redefinido para até 24 h. Live desconta o intervalo do resgate; Idle desconta a duração da sessão. Follow, missão e drop não consomem tempo. Idle tem teto acumulado de 8 h e aceita sessões fracionadas. Uma ação sem tempo suficiente é rejeitada sem pagar a recompensa.
- O Idle usa faixas **acumuladas por ciclo**: 4 h a 100%, 2 h a 50% e 2 h a 25% inicialmente. Abrir outra sessão não reinicia a faixa. Não recebe bônus de nível e não gera resgates de live, emoji ou baú. **Renovar tempo** reinicia orçamento e faixas, preservando o inventário e os saldos.
- **Resetar ações / MMR** zera contadores, ganhos monitorados e MMR; preserva XP, moedas, inventário e tempo. **Resetar inventário** zera itens/materiais e repõe os baús iniciais, preservando os demais dados. **Resetar perfil completo** volta tudo ao início.
- Dados anteriores são migrados sem apagar saldos; os novos contadores começam zerados na atualização. O contador histórico de resgates de live continua separado, para manter a cadência dos baús.

Combinar baús é uma receita garantida: N normais produzem 1 raro e M raros produzem 1 épico; portanto N×M normais equivalem a 1 épico. Os números não são chance de sucesso. As porcentagens das tabelas de baús são as chances dos materiais ao abrir.

Drop de emoji usa três etapas: **chance por resgate × peso da raridade / soma dos pesos × peso do item / soma dos pesos do grupo**. Com chance de 20%, comuns com peso 70 de um total de 100 e três comuns com pesos iguais, cada comum tem 20%×70%×1/3 = 4,67% por resgate. Preço não interfere nesse sorteio.

## GitHub Pages: brincar direto no navegador

A aplicação também tem uma versão **100% estática**, com roletas, resgates, drops, inventário, baús, regras e gráficos funcionando sem servidor Node.js ou API. Os sorteios e cálculos acontecem no navegador.

O workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) já está preparado para as branches `master` e `main`, publicando somente a branch padrão do repositório.

1. Envie estas alterações ao repositório `MOS-gg/mos-lab`.
2. No GitHub, abra **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Após um push na branch padrão, acompanhe **Actions → Publish MOS Lab to GitHub Pages**. Também é possível usar **Run workflow** na branch padrão.
4. Quando terminar, abra a URL exibida pelo deployment. O endereço esperado deste repositório é `https://mos-gg.github.io/mos-lab/` (só fica disponível após ativar o Pages e concluir o primeiro deployment).

O build usa caminhos relativos, funcionando tanto na raiz quanto em `/mos-lab/`. O artifact publicado contém somente `dist-pages/`. Os valores iniciais vêm de `data/defaults.json`; `data/state.json`, `data/profile.json`, planilha e backups locais não são incluídos no artifact. O código-fonte pode ser visível conforme a privacidade do repositório.

### Como os dados são salvos

- Alterações ficam em JSON no **localStorage deste navegador**, separadas por caminho do site.
- Fechar e reabrir o site no mesmo navegador mantém regras e inventário, enquanto os dados do site forem preservados.
- **Exportar JSON** baixa `mos-lab-backup.json`, com **regras e inventário completos**. Use **Importar JSON** em outro navegador/dispositivo para continuar o teste.
- JSONs antigos contendo só regras continuam aceitos e preservam o inventário atual.
- Não há sincronização automática entre dispositivos, nem gravação nos arquivos do repositório pelo Pages. Limpar dados do site ou usar outra sessão privada pode remover o teste local. Guarde um backup exportado.
- Atualizações do site não sobrescrevem os testes já salvos. **Restaurar planilha** aplica os padrões publicados; o reset do perfil continua separado.
- Dados inválidos e falta de espaço geram uma mensagem de erro; o aplicativo não diz que salvou quando a gravação falha. Um backup completo pode recuperar dados corrompidos.

### Testar a versão estática localmente

```powershell
npm run dev:pages
```

Abra `http://127.0.0.1:5175`. Para conferir o artifact final:

```powershell
npm run build:pages
npm run preview:pages
```

Abra `http://127.0.0.1:4175`. Para verificar a versão estática em um servidor que simula `/mos-lab/`, sem API:

```powershell
npm run build:pages
npm run test:pages
```

O teste usa o Chrome já instalado e contextos de navegador isolados; não altera os JSONs em `data/`. O modo local original (`npm run dev` / `npm start`) continua usando os arquivos do servidor. Nesse modo, a importação de backup completo também restaura regras e perfil.

## Perfil de teste e painel atualizado

A terceira guia, **Perfil de teste**, guarda o jogador fictício em `data/profile.json`, separado das projeções. Cada ação é calculada no servidor e gravada antes da confirmação na interface. Há backup em `data/profile.backup.json` e histórico das últimas 80 ações.

- **Resgatar live:** paga uma ação Assistir, usando os multiplicadores do nível atual do perfil; tenta sortear emoji/item por resgate e baú normal a cada grupo configurado de resgates. Não soma MMR base diário ou poção. Cada emoji/item repetido aumenta a quantidade no inventário.
- **Roletas:** normal e premium usam os pesos de Regras, descontam o custo por giro e entregam um único resultado. A normal contém baú normal; a premium contém baú raro. Os setores mostram as probabilidades, e a roda termina no prêmio sorteado.
- **Abrir baú:** consome um baú normal, raro ou épico e sorteia um material de craft, segundo as taxas da tabela. As chances precisam somar 100%.
- **Combinar:** consome a quantidade configurada de baús normais para produzir um raro, ou de raros para produzir um épico. Não existe categoria acima de épico.
- **Resetar pseudo inventário:** reinicia XP, MMR, resgates, itens, materiais e histórico; moedas e baús voltam aos saldos iniciais das Regras.

Os novos blocos **Drop de emojis & itens por resgate** e **Perfil de teste & custos das roletas** editam chance de drop, pesos, raridades, custos e saldos iniciais. Foram propostos inicialmente 20% de chance de item, pesos de raridade 70/22/7/1, 50.000 moedas fictícias, 4 baús normais, 2 raros e 1 épico; os giros custam 100/1.000 moedas. São parâmetros de teste para ajustar, sem valor real.

Em **Sua rotina**, dias de falta por mês definem a base do calendário; os campos mensais podem substituir a quantidade no modo de distribuição, e os cliques no calendário adicionam faltas extras à base. **Limpar faltas** apaga ajustes mensais e extras, preserva o campo da rotina e retorna à distribuição no fim do mês. Para zerar tudo, zere também o campo da rotina. O nível de referência fica na rotina; o dia de teste e uma calculadora independente de moedas ficam ao lado. O gráfico maior aparece abaixo, com legendas de nível ocultáveis e valores da curva ativa.

Ganhos aparecem em quatro grupos de período. XP usa azul, moedas amarelo e MMR verde. Níveis alcançados ficam verdes; metas fora da temporada, vermelhas. O Diário mostra os 120 dias com filtros de rotina/situação. As visualizações de horas de farm e de poções possíveis foram removidas; receitas seguem editáveis em Regras.

JSONs antigos são migrados preservando suas configurações. As cópias anteriores à atualização ficam em `data/*.v1.backup.json`. Para testes isolados, o servidor aceita `MOS_DATA_DIR` apontando para uma pasta com `state.json` e `profile.json`.

## Executar

Requer Node.js 20.19+ ou 22.12+.

```powershell
npm install
npm run dev
```

Abra **http://127.0.0.1:5173**. O terminal precisa continuar aberto para ler e gravar o JSON.

Para executar a versão compilada, com a mesma persistência:

```powershell
npm run build
npm start
```

Abra **http://127.0.0.1:4173**. A pasta `dist` sozinha não grava arquivos; use o servidor fornecido.

## Usar

- **Simulador:** rotina editável, três cenários, ganhos diários/semanais/mensais/120 dias, calendário de faltas e curvas de XP, moedas, MMR ou níveis. Clique nas legendas para ocultar rotinas. Linhas contínuas são o ideal sem faltas; tracejadas aplicam as faltas.
- **Regras & economia:** 14 blocos expansíveis com parâmetros gerais, ações, níveis, Idle, Taskboard, quests, drops, poções, roletas, tickets, baús, craft, drops de itens e regras do perfil.
- **Outros blocos do Simulador:** metas por nível, dia de teste, tickets, Taskboard normal/VIP, quests, baús, materiais, receitas e diário de 120 dias exportável em CSV.
- Os campos lilás recalculam imediatamente. O salvamento ocorre automaticamente após uma breve pausa; o botão **Salvar** antecipa a gravação. O status superior confirma sucesso ou informa erro.
- Os botões superiores exportam/importam a configuração em JSON. Em Regras, **Restaurar planilha** retorna aos valores originais após confirmação.

## Persistência

- `data/state.json`: configuração atual, lida ao abrir a aplicação e gravada pelo servidor.
- `data/defaults.json`: valores originais importados, usados na restauração.
- `data/state.backup.json`: cópia anterior à última gravação bem-sucedida.

A gravação usa arquivo temporário e renomeação, com fila para evitar sobreposição. Um JSON incompleto ou inválido é rejeitado. Para alterar `state.json` manualmente, feche a aplicação antes e preserve sua estrutura. Não há sincronização automática entre abas abertas; use uma aba por vez.

## Regras do cálculo

1. Uma temporada tem 120 dias; cada mês tem 30.
2. **Painel** usa sua rotina. **Sem Idle** usa as quantidades padrão em Regras. **Com Idle** usa as mesmas quantidades com Idle adicional.
3. O nível no início do dia define os multiplicadores de XP/moedas e o MMR base diário. As curvas podem ser antiga, 4 meses ou ajustável.
4. Idle usa faixas marginais: inicialmente 4 h a 100%, 2 h a 50% e 2 h a 25%.
5. Faltas interrompem ganhos e descontam a porcentagem configurada do XP acumulado até a véspera, inclusive em dias consecutivos. Não removem moedas/MMR anteriores.
6. Drop e poção entram somente no Painel. O drop repete o dia escolhido e não recebe multiplicador de nível. A poção usa primeiro follows e depois lives, até o limite de usos.
7. O nível de referência é usado no dia de teste. O início da temporada só muda quando você escolhe começar nesse nível. O XP fixo opcional substitui somente o ganho básico diário de XP do Painel.
8. Taskboard e quests automáticos são opcionais, desligados inicialmente para reproduzir o Simulador original. O Taskboard normal recebe tarefas comuns e repete a menor para completar vagas; o VIP usa a média de sorteio sem reposição. Metas verificam a atividade do dia. Quests pagam cada etapa uma vez; faltas preservam progresso. São prêmios fixos adicionais, sem bônus de nível.
9. Médias manuais de Taskboard/Quest e prêmios automáticos são aditivos. A interface avisa quando ambos estiverem ligados.
10. No Simulador, roletas, baús e craft são estimativas separadas das curvas. No Perfil de teste, ações alteram o inventário real do JSON. As chances de cada raridade de baú devem somar 100%. Materiais da mesma raridade têm chances iguais. Fusão só é aplicada ao usar o botão Combinar.
11. Poder de compra de tickets e quantidades de craft são alternativas independentes usando todo o saldo/estoque. Não devem ser somadas.
12. Compras de emojis não descontam moedas automaticamente. Emblemas VIP e Área VIP estão documentados; os emblemas não são somados ao MMR diário, como na planilha. Mercado de materiais não confirmado permanece informativo.

## Verificar

```powershell
npm test
npm run build
```

Os testes comparam XP, moedas e MMR com os valores armazenados no Excel para os três cenários nos dias 1, 7, 30 e 120; também cobrem faltas, níveis, Idle, quests, roletas e validação.

Com o servidor de desenvolvimento ativo e Google Chrome instalado:

```powershell
npm run test:ui
```

O teste de navegador altera temporariamente configuração e perfil, verifica gravação em disco e restaura o estado anterior ao terminar. Prefira uma instância separada com `MOS_DATA_DIR` e `APP_URL`; assim não interfere nos dados em uso. Capturas são criadas em `test-results/`.

Para repetir a importação inicial da planilha, com Python 3:

```powershell
python scripts/import_excel.py
```

O importador atualiza os padrões e as referências de teste, preservando `state.json` se ele já existir. Alterar o Excel não sincroniza automaticamente a aplicação.

## Arquivos principais

- `src/engine.js`: simulação, níveis, faltas, Taskboard e quests.
- `src/main.js`: interface e editores.
- `src/chart.js`: gráfico SVG interativo, sem biblioteca adicional.
- `src/style.css`: tema escuro e layout responsivo.
- `api.mjs`: leitura, validação e gravação do JSON.
- `vite.config.js`: servidor local da API durante o desenvolvimento.
- `server.mjs`: servidor da versão compilada.
- `scripts/import_excel.py`: importação inicial usando somente a biblioteca padrão do Python.

Os rótulos das roletas no Simulador, em Regras e no Perfil usam os valores atuais de moedas e baú.

Roletas: comum grátis (0 moedas), sem limite no laboratório para testar probabilidades; premium começa em 2.000 moedas. Regras permite editar os dois custos, adicionar/remover opções (1–100 por roleta), editar rótulos e configurar peso, moedas e baú. Rótulos personalizados aparecem junto do prêmio real. Backups aceitam essas listas variáveis.

Loja compacta reúne emojis, itens e os 12 materiais de craft, sem vendedor. Preços sugeridos dos materiais: comuns 100–250, raros 600–1.000 e lendários 2.000–4.000 moedas. Edite em Regras → Loja; os custos de referência das nove receitas atualizam junto. São referências de catálogo: não há compra ou desconto automático, e preços isolados não garantem equilíbrio monetário.
