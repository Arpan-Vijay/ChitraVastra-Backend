exports.askQuestionForSnowflake = async (req, res) => {
  const startTime = Date.now();
  const { question, dashboardId, queryInput } = req.body;
  const accountId = "ZJUGMNH-YCB30392";
  const username = "YOGESHRAIDE";

  try {
    // 1) Load dashboard config & chart metadata in parallel
    const dashboardData = await getDomoDatasetId(dashboardId);
    const { dataset, schema_name, tables_name, query_prompt: queryPrompt } = dashboardData;

    // 2) Connect & set context
    const conn = await exports.createSnowflakeConnection(accountId, username);
    await executeQuery(conn, `USE DATABASE "${dataset}"`);
    await executeQuery(conn, `USE SCHEMA "${schema_name}"`);
    let query;

    // 3) Get column info & build LLM prompt
    if (!queryInput) {
      const tableInfoQuery = `
        SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = '${tables_name}'
          AND TABLE_SCHEMA = '${schema_name}'
      `;
      const tableInfo = await executeQuery(conn, tableInfoQuery);

      // Group columns by table
      const groupedTableInfo = tableInfo.reduce((acc, { TABLE_NAME, COLUMN_NAME, DATA_TYPE }) => {
        acc[TABLE_NAME] = acc[TABLE_NAME] || [];
        acc[TABLE_NAME].push({ column_name: COLUMN_NAME, data_type: DATA_TYPE });
        return acc;
      }, {});

      // Build query prompt
      const queryPromptFinal = `You are a Snowflake SQL expert. Generate an optimized SQL query that answers:
        "${question}"
        Using this schema:
        ${JSON.stringify(groupedTableInfo, null, 2)}
        Guidelines:
        ${queryPrompt || `- Use table/column descriptions
        - Only apply relevant instructions
        Respond ONLY with: {"query":"SELECT ... "}`}`;

      // 4) Generate SQL
      const queryResp = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: queryPromptFinal }],
        tools: [
          {
            type: "function",
            function: {
              name: "return_sql_query",
              description: "Returns a SQL query based on the provided table schema and question.",
              parameters: {
                type: "object",
                properties: {
                  query: {
                    type: "string",
                    description: "The generated SQL query to answer the given question."
                  }
                },
                required: ["query"]
              }
            }
          }
        ],
        tool_choice: { type: "function", function: { name: "return_sql_query" } },
        temperature: 0.1,
        top_p: 0.95,
        frequency_penalty: 0,
        presence_penalty: 0.1,
        max_tokens: 16000
      });

      query = JSON.parse(queryResp.choices[0].message.tool_calls[0].function.arguments).query;

    } else {
      query = queryInput;
    }

    // 5) Execute SQL & filter out any "all null" rows
    const rawResults = await executeQuery(conn, query);
    const filtered = rawResults.filter(row =>
      Object.values(row).some(val => val != null)
    );
    const processedResults = filtered.slice(0, 1000);

    // 6) Build the Domo-style payload from processedResults
    const domoResult = {
      columns: Object.keys(processedResults[0] || {}).map(name => ({ name })),
      rows: processedResults.map(row => Object.values(row))
    };

    // 7) Define the column semantics - backend only cares about business meaning
    if (domoResult.columns && domoResult.columns.length > 0) {
      const monetaryTerms = [
        'sales', 'revenue', 'profit', 'margin', 'income', 'cost', 'expense', 'budget', 'amount', 'price', 'value', 'commission',
        'discount', 'payment', 'billing', 'invoice', 'salary', 'wage', 'compensation', 'fee', 'charge'
      ];

      const containsAny = (str, keywords) => keywords.some(keyword => str.includes(keyword));

      domoResult.columns = domoResult.columns.map((column) => {
        const name = column.name.toLowerCase();

        // SEMANTIC TYPE 1: MONETARY VALUES
        const isMonetaryValue =
          monetaryTerms.some(term =>
            name.endsWith(term) || name.endsWith(`_${term}`)
          ) ||
          (containsAny(name, monetaryTerms) &&
            !name.startsWith('sales_year') &&
            !name.startsWith('sales_quarter') &&
            !name.startsWith('sales_month') &&
            !name.startsWith('sales_week') &&
            !name.startsWith('sales_day'));

        // SEMANTIC TYPE 2: PERCENTAGE VALUES
        const isPercentageValue = containsAny(name, [
          'percent', 'pct', 'rate', 'ratio', 'growth', 'change',
          'score', 'achieved', 'target_pct', 'completion', 'efficiency'
        ]);

        if (isMonetaryValue) {
          return { ...column, format: "$" };  // Ensure monetary value is formatted as $
        } else if (isPercentageValue) {
          return { ...column, format: "%" };  // Ensure percentage values are formatted as %
        }

        return column;
      });
    }

    console.log(`askQuestionForSnowflake finished in ${Date.now() - startTime}ms`);
    console.log("RESULTS", domoResult);
    return res.json({ domoResult, query });

  } catch (err) {
    console.error("Error in askQuestionForSnowflake:", err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
};


exports.getChartTypeMappingsandInsights = async (req, res) => {
  console.log("Starting getChartTypeMappingsandInsights function");
  const startTime = Date.now();
  const { question, dashboardId, responseData } = req.body;
  console.log(`Input: question="${question}", dashboardId=${dashboardId}`);

  try {
    // 0) validate responseData
    if (
      !responseData ||
      !Array.isArray(responseData.columns) ||
      !Array.isArray(responseData.rows)
    ) {
      console.error("Invalid responseData format");
      return res.status(400).json({
        error:
          "Invalid responseData format. Expected { columns:[{name}], rows:[[...]] }"
      });
    }

    console.log(`Data validation passed: ${responseData.columns.length} columns, ${responseData.rows.length} rows`);

    // 1) turn columns/rows into array of objects
    const { columns, rows } = responseData;
    // -------------- NEW – formats lookup ($ / %) -----------------
    const columnFormats = columns.reduce((m, c) => {
      if (c.format) m[c.name] = c.format;   // e.g. {TOTAL_SALES_AMOUNT: "$"}
      return m;
    }, {});
    const getFmt = col => columnFormats[col];   // helper
    // --------------------------------------------------------------

    const data = rows.map(r =>
      columns.reduce((o, col, i) => {
        o[col.name] = r[i];
        return o;
      }, {})
    );
    console.log(`Transformed data into object format: ${data.length} rows`);

    // 2) fetch chart types from database 
    console.log("Fetching chart types and dashboard data from database");
    const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
    let chartTypes = [];
    let dashboardData = {};

    try {
      // Fetch chart types
      const [rows] = await connection.promise().query(
        "SELECT chart_name, chart_category, chart_structure FROM chart_types"
      );
      chartTypes = rows;
      console.log(`Retrieved ${chartTypes.length} chart types from database`);

      // Fetch dashboard data
      if (dashboardId) {
        const [dashboardRows] = await connection.promise().query(
          "SELECT graph_prompt, summary_prompt FROM dashboard_and_asset_info WHERE id = ?",
          [dashboardId]
        );
        dashboardData = dashboardRows[0] || {};
        console.log(`Retrieved dashboard data for ID ${dashboardId}`);
      }
    } finally {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      console.log("Database connection closed");
    }

    const {
      graph_prompt: graphPrompt = "",
      summary_prompt: summaryPrompt = ""
    } = dashboardData;

    // 3) build LLM prompt for insights and chart suggestions
    const colCount = columns.length;
    const rowCount = data.length;
    const availableCharts = chartTypes.map(t => t.chart_name).join(", ");
    console.log(`Building prompt with ${colCount} columns and ${rowCount} rows`);

    const llmPrompt = `As a Business Analyst, analyze this dataset (${colCount} cols × ${rowCount} rows):
${JSON.stringify(data, null, 2)}
and the question asked : "${question}". Provide deep actionable insights supported by appropriate data which can help the business.

Guidelines:
- Start with "Based on provided data, "
- Include actual numerical values

${graphPrompt ? `\nChart instructions: ${graphPrompt}` : ""}
${summaryPrompt ? `\nAnalysis instructions: ${summaryPrompt}` : ""}

Respond **ONLY** with JSON in exactly this form:

{
  "insights":            [string, …],
}
`;

    // 4) tool definition
    const insightsTool = [
      {
        type: "function",
        function: {
          name: "generate_insights",
          description:
            "Generate analytical insights and chart suggestions based on tabular data and a business question.",
          parameters: {
            type: "object",
            properties: {
              insights: {
                type: "array",
                items: { type: "string" },
                description: "Key insights derived from the data"
              },


            },
            required: ["insights"]
          }
        }
      }
    ];

    // 5) call into OpenAI
    console.log("Calling OpenAI for insights and chart suggestions");
    const insightsResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: llmPrompt }],
      tools: insightsTool,
      tool_choice: { type: "function", function: { name: "generate_insights" } },
      temperature: 0.2,
      max_tokens: 16000
    });

    // 6) extract the function call result
    const toolCall = insightsResp.choices[0].message.tool_calls?.[0];
    if (!toolCall?.function?.arguments) {
      console.error("OpenAI did not return a valid payload");
      throw new Error("OpenAI did not return a valid payload.");
    }

    let insightsResult = { insights: [] };
    try {
      if (toolCall?.function?.arguments) {
        insightsResult = JSON.parse(toolCall.function.arguments);
        console.log(`Retrieved ${insightsResult.insights.length} insights from OpenAI`);
        if (insightsResult.chart_types) {
          console.log(`AI suggested chart types: ${insightsResult.chart_types.join(', ')}`);
        }
      }
    } catch (error) {
      console.error("Failed to parse OpenAI response:", error);
    }

    // Now we'll implement the combined chart mapping functionality
    console.log("Starting chart mapping process");

    let chart_types = []; // Initialize chart_types here
    let chart_type_mappings = []; // Initialize chart_type_mappings here

    // Skip processing if data is insufficient
    if (!data?.length || data.length === 1) {
      console.log("Insufficient data for chart mapping");
      return res.json({
        insights: insightsResult.insights || [],
        chart_types: [],
        chart_type_mappings: []
      });
    }

    /*────────────────── 1. Detect column types ──────────────────*/
    const cols = Object.keys(data[0]);
    console.log(`Analyzing ${cols.length} columns for type detection`);

    const dateCols = cols.filter(c =>
      data.some(r => r[c] instanceof Date ||
        (typeof r[c] === 'string' && !isNaN(Date.parse(r[c])))));
    console.log(`Detected ${dateCols.length} date columns: ${dateCols.join(', ')}`);

    let numericCols = cols.filter(c =>
      data.some(r => typeof r[c] === 'number' ||
        (!isNaN(parseFloat(r[c])) && r[c] !== null && r[c] !== ''))
    ).filter(c => !dateCols.includes(c));
    console.log(`Detected ${numericCols.length} numeric columns: ${numericCols.join(', ')}`);

    const stringCols = cols.filter(c =>
      data.some(r => typeof r[c] === 'string' && r[c] !== null));
    console.log(`Detected ${stringCols.length} string columns: ${stringCols.join(', ')}`);

    /*────────  quick helpers needed later ────────*/
    const uniqSize = c => new Set(data.map(r => r[c]).filter(v => v != null)).size;
    const LOW_CARD = Math.ceil(data.length * 0.2);
    const isLowCard = c => uniqSize(c) <= LOW_CARD;
    const looksNumericId = c => numericCols.includes(c) && /(^id_?|_?id$)/i.test(c);

    const isYear = c =>
      numericCols.includes(c) &&
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1900 && r[c] <= (new Date().getFullYear() + 1));

    /*────────────────── 2. Pick best columns – used by mappers ─*/
    const measureRe = /total|sum|amount|quantity|qty|sales|revenue|profit|cost|price|target|count$/i;


    let measureCols = numericCols.filter(c => !isYear(c) && !isLowCard(c));
    // If no columns matched the complex filter, try just using measureRe
    if (!measureCols.length) {
      measureCols = numericCols.filter(c => measureRe.test(c));
    }
    // If still nothing, fallback to all numeric columns
    if (!measureCols.length) {
      measureCols = numericCols.filter(c => !isYear(c)) || numericCols;
    }

    const profitRe = /margin|profit|net/i;
    measureCols.sort((a, b) =>
      profitRe.test(b) - profitRe.test(a));

    const bestValueColumn = measureCols[0] || cols[0];
    console.log(`Selected best value column: ${bestValueColumn}`);

    const dimRe = /name|category|type|region|country|segment|date|year|month|quarter|day|rep/i;
    let dimensionCols = [...stringCols, ...dateCols].filter(c => dimRe.test(c));
    if (!dimensionCols.length) dimensionCols = [...stringCols, ...dateCols];
    if (!dimensionCols.length && numericCols.length) {      // all‑numeric table
      dimensionCols = numericCols.filter(c => !looksNumericId(c));
    }
    console.log(`Identified dimension columns: ${dimensionCols.join(', ')}`);

    const bestCategoryColumn =
      dimensionCols[0] || cols.find(c => c !== bestValueColumn) || cols[0];
    console.log(`Selected best category column: ${bestCategoryColumn}`);

    const secondaryDimensions = dimensionCols.filter(c => c !== bestCategoryColumn);
    const secondaryMeasures = numericCols.filter(c => c !== bestValueColumn);
    console.log(`Secondary dimensions: ${secondaryDimensions.join(', ')}`);
    console.log(`Secondary measures: ${secondaryMeasures.join(', ')}`);

    /*────────────────── 3. Ask AI for chart types ───────────────*/
    // Build prompt for AI to select chart types
    console.log("Building prompt for chart type selection");
    // const sampleRows = data.slice(0, 10);
    const fullTable = JSON.stringify({ columns, rows }, null, 2);
    const chartList = chartTypes.map(
      t => `- ${t.chart_name}: ${t.chart_structure}`
    ).join('\n');



    const chartSelectionPrompt = `
You are a senior data‑viz consultant.
Given:
• Business question:  "${question}"
• Data (all ${rows.length} rows):
${fullTable}

• Available chart types with their structure:
${chartList}

Rules:
1. Return **1 to 3** chart names from the list, ranked best‑first.
2. Choose only charts that will clearly answer the question and work with the data.
3. Respond **ONLY** with JSON:  {"charts":[ "...", ... ]}  – no commentary.
4. ADDITIONAL INFORMATION : ${graphPrompt}`;

    // Tool for chart selection
    const chooseTool = [{
      type: "function",
      function: {
        name: "pick_charts",
        description: "Selects 1‑3 chart names for the given dataset",
        parameters: {
          type: "object",
          properties: { charts: { type: "array", items: { type: "string" } } },
          required: ["charts"]
        }
      }
    }];

    console.log("Calling OpenAI for chart type selection");
    const chartSelectionResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: chartSelectionPrompt }],
      tools: chooseTool,
      tool_choice: { type: "function", function: { name: "pick_charts" } },
      temperature: 0.3,
      max_tokens: 400
    });

    // Extract AI chart choices
    const chartToolCall = chartSelectionResp.choices[0].message.tool_calls?.[0];
    if (!chartToolCall?.function?.arguments) {
      console.log("OpenAI did not return valid chart selections");
      return res.json({
        insights: insightsResult.insights || [],
        chart_types: [],
        chart_type_mappings: []
      });
    }

    const aiPicks = JSON.parse(chartToolCall.function.arguments).charts || [];
    const validChartNames = chartTypes.map(t => t.chart_name);
    const aiChoices = aiPicks.filter(p => validChartNames.includes(p)).slice(0, 4);
    console.log(`AI selected chart types: ${aiChoices.join(', ')}`);

    /* No valid AI picks → early exit */
    if (!aiChoices.length) {
      console.log("No valid chart types selected by AI");
      return res.json({
        insights: insightsResult.insights || [],
        chart_types: [],
        chart_type_mappings: []
      });
    }

    /*────────────────── 4. Helper functions for mapping ───────────────*/
    const safeNumber = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
    const countLikeRe = /_?count$/i;
    const priceLikeRe = /price|unit.*price|rate|percent(age)?|cost/i;

    const aggregateByCategory = (catCol, valCol, useAvg = false, useCount = false) => {
      const sum = {}, cnt = {};
      data.forEach(r => {
        const k = r[catCol];
        if (k == null) return;
        if (useCount) sum[k] = (sum[k] || 0) + 1;
        else sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
        cnt[k] = (cnt[k] || 0) + 1;
      });
      return {
        categories: Object.keys(sum),
        values: Object.keys(sum).map(k => useAvg ? sum[k] / cnt[k] : sum[k])
      };
    };

    const getUnique = col =>
      [...new Set(data.map(r => r[col]).filter(v => v != null))].sort();

    const parseStruct = s => {
      try { return typeof s === 'string' ? JSON.parse(s) : s; }
      catch { return {}; }
    };

    /*────────────────── 5. Build mappings ONLY for AI picks ─────*/
    console.log("Building chart mappings for AI selected chart types");
    // const chart_type_mappings = [];

    for (const cTypeObj of chartTypes) {
      if (!aiChoices.includes(cTypeObj.chart_name)) continue;      // skip non‑AI picks
      console.log(`Processing chart mapping for: ${cTypeObj.chart_name}`);

      const chartName = cTypeObj.chart_name;
      const chartStructure = parseStruct(cTypeObj.chart_structure);
      const mapping = {};           // fill per chart

      /*  ▸ Horizontal Bar  */
      if (/Horizontal Bar Chart/i.test(chartName)) {
        console.log("Mapping Horizontal Bar Chart");
        const catKey = chartStructure.yAxis === 'category' ? bestCategoryColumn : bestValueColumn;
        const valKey = chartStructure.xAxis === 'value' ? bestValueColumn : bestCategoryColumn;
        const agg = aggregateByCategory(
          catKey,
          valKey,
          priceLikeRe.test(valKey),
          countLikeRe.test(valKey)
        );
        if (!agg.categories.length) {
          console.log("No categories found for Horizontal Bar Chart, skipping");
          continue;
        }
        Object.assign(mapping, {
          xAxis: valKey,
          yAxis: catKey,
          xValues: agg.values,
          yValues: agg.categories,
          valueFormat: getFmt(valKey)
        });
        console.log(`Mapped ${agg.categories.length} categories for Horizontal Bar Chart`);
      }

      /*  ▸ Vertical Column  */
      else if (/Vertical Column Chart/i.test(chartName)) {
        console.log("Mapping Vertical Column Chart");
        const catKey = chartStructure.xAxis === 'category' ? bestCategoryColumn : bestValueColumn;
        const valKey = chartStructure.yAxis === 'value' ? bestValueColumn : bestCategoryColumn;
        const agg = aggregateByCategory(
          catKey,
          valKey,
          priceLikeRe.test(valKey),
          countLikeRe.test(valKey)
        );
        if (!agg.categories.length) {
          console.log("No categories found for Vertical Column Chart, skipping");
          continue;
        }
        Object.assign(mapping, {
          xAxis: catKey,
          yAxis: valKey,
          xValues: agg.categories,
          yValues: agg.values,
          valueFormat: getFmt(valKey)
        });
        console.log(`Mapped ${agg.categories.length} categories for Vertical Column Chart`);
      }

      /*  ▸ Basic Line  */
      else if (/Basic Line Chart/i.test(chartName)) {
        console.log("Mapping Basic Line Chart");
        const agg = aggregateByCategory(bestCategoryColumn, bestValueColumn);
        if (!agg.categories.length) {
          console.log("No categories found for Basic Line Chart, skipping");
          continue;
        }
        const sorted = agg.categories.map((c, i) => ({ c, v: agg.values[i] }))
          .sort((a, b) => {
            const da = new Date(a.c), db = new Date(b.c);
            return (!isNaN(da) && !isNaN(db)) ? da - db
              : String(a.c).localeCompare(String(b.c));
          });
        Object.assign(mapping, {
          xAxis: bestCategoryColumn,
          yAxis: bestValueColumn,
          xValues: sorted.map(o => o.c),
          yValues: sorted.map(o => o.v),
          valueFormat: getFmt(bestValueColumn)
        });
        console.log(`Mapped ${sorted.length} points for Basic Line Chart`);
      }

      /*  ▸ Pie  */
      else if (/Pie Chart/i.test(chartName)) {
        console.log("Mapping Pie Chart");
        const agg = aggregateByCategory(bestCategoryColumn, bestValueColumn);
        if (!agg.categories.length) {
          console.log("No categories found for Pie Chart, skipping");
          continue;
        }
        mapping.data = agg.categories.map((n, i) => ({ name: n, value: agg.values[i] }))

          .sort((a, b) => b.value - a.value);
        mapping.valueFormat = getFmt(bestValueColumn);
        console.log(`Mapped ${mapping.data.length} segments for Pie Chart`);
      }

      /*  ▸ Heat Map  */
      else if (/Heat Map/i.test(chartName)) {
        console.log("Mapping Heat Map");
        /* ───────────── Case A  (1 category  ≥2 numeric metrics) ───────────── */
        if (secondaryDimensions.length === 0 || secondaryDimensions[0] === bestCategoryColumn) {
          console.log("Heat Map Case A: Single category with multiple metrics");
          const rowDim = bestCategoryColumn;            // products
          const metrics = numericCols.slice(0, 6);       // limit columns if huge
          if (metrics.length < 2) {
            console.log("Not enough metrics for Heat Map Case A, skipping");
            continue;
          }

          const yVals = getUnique(rowDim);                // product list
          const matrix = yVals.map(prod =>
            metrics.map(m =>
              /* null instead of 0 so ECharts can skip empty cells */
              data.find(r => r[rowDim] === prod)?.[m] ?? null
            )
          );

          mapping.xAxis = 'metric';
          mapping.yAxis = rowDim;
          mapping.xValues = metrics;
          mapping.yValues = yVals;
          mapping.valueMatrix = matrix;
          mapping.valueFormat = getFmt(bestValueColumn);
          console.log(`Heat Map Case A: ${yVals.length} rows × ${metrics.length} columns`);
        } else {
          /* ───────────── Case B  (two real categories) ───────────── */
          console.log("Heat Map Case B: Two categories");
          const rowDim = secondaryDimensions[0] || bestCategoryColumn;
          const colDim = secondaryDimensions[1];
          const yVals = getUnique(rowDim);
          const xVals = getUnique(colDim);
          if (!yVals.length || !xVals.length) {
            console.log("Not enough unique values for Heat Map Case B, skipping");
            continue;
          }

          const matrix = yVals.map(y =>
            xVals.map(x => {
              const hit = data.find(r => r[rowDim] === y && r[colDim] === x);
              return hit ? safeNumber(hit[bestValueColumn]) : null;
            })
          );

          mapping.xAxis = colDim;
          mapping.yAxis = rowDim;
          mapping.xValues = xVals;
          mapping.yValues = yVals;
          mapping.valueMatrix = matrix;
          mapping.valueFormat = getFmt(bestValueColumn);
          console.log(`Heat Map Case B: ${yVals.length} rows × ${xVals.length} columns`);
        }
      }

      // Horizontal Grouped Bar Chart Logic
      else if (/Horizontal Grouped Bar Chart/i.test(chartName)) {
        console.log("Mapping Horizontal Grouped Bar Chart");
        let groupingDim = secondaryDimensions.find(c =>
          stringCols.includes(c) || dateCols.includes(c));

        /* If groupingDim is a 1‑to‑1 alias of bestCategoryColumn
          (e.g. code vs description) treat as *single* category.   */
        if (groupingDim) {
          const key = r => `${r[bestCategoryColumn]}|${r[groupingDim]}`;
          const uniquePairs = new Set(data.map(key)).size;
          if (uniquePairs === data.length) {
            console.log("Grouping dimension is 1:1 with category, treating as single category");
            groupingDim = null;                // ignore it
          }
        }

        if (groupingDim) {
          console.log(`Using grouping dimension: ${groupingDim}`);
          const cats = getUnique(bestCategoryColumn);
          const groups = getUnique(groupingDim);
          mapping.series = groups.map(g => ({
            name: String(g),
            type: 'bar',
            data: cats.map(cat =>
              data.filter(r =>
                r[bestCategoryColumn] === cat && r[groupingDim] === g
              ).reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
            )
          }));
          mapping.yAxis = bestCategoryColumn;
          mapping.xAxis = bestValueColumn;
          mapping.valueFormat = getFmt(bestValueColumn);
          console.log(`Mapped ${cats.length} categories with ${groups.length} groups`);
        } else {
          console.log("No grouping dimension, using multiple measures");
          // For measures like UNIT_SELLING_PRICE and TOTAL_QUANTITY_SOLD
          const measures = [bestValueColumn, ...secondaryMeasures];
          const uniqueCategories = getUnique(bestCategoryColumn);

          mapping.series = measures.map(m => ({
            name: m,
            type: 'bar',
            data: uniqueCategories.map(cat => {
              // Get all rows for this category and sum up the values
              const totalValue = data
                .filter(r => r[bestCategoryColumn] === cat)
                .reduce((sum, r) => sum + safeNumber(r[m]), 0);

              return { name: cat, value: totalValue, format: getFmt(m) };
            }),
            format: getFmt(m),
          }));
          mapping.yAxis = bestCategoryColumn;
          mapping.xAxis = 'value';
          console.log(`Mapped ${uniqueCategories.length} categories with ${measures.length} measures`);
        }
      }

      // Vertical Grouped Bar Chart Logic
      else if (/Vertical Grouped Bar Chart/i.test(chartName)) {
        console.log("Mapping Vertical Grouped Bar Chart");
        let groupingDim = secondaryDimensions.find(c =>
          stringCols.includes(c) || dateCols.includes(c));

        /* If groupingDim is a 1‑to‑1 alias of bestCategoryColumn
          (e.g. code vs description) treat as *single* category.   */
        if (groupingDim) {
          const key = r => `${r[bestCategoryColumn]}|${r[groupingDim]}`;
          const uniquePairs = new Set(data.map(key)).size;
          if (uniquePairs === data.length) {
            console.log("Grouping dimension is 1:1 with category, treating as single category");
            groupingDim = null;                // ignore it
          }
        }

        if (groupingDim) {
          console.log(`Using grouping dimension: ${groupingDim}`);
          const cats = getUnique(bestCategoryColumn);
          const groups = getUnique(groupingDim);
          mapping.series = groups.map(g => ({
            name: String(g),
            type: 'bar',
            data: cats.map(cat =>
              data.filter(r =>
                r[bestCategoryColumn] === cat && r[groupingDim] === g
              ).reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
            )
          }));
          mapping.xAxis = bestCategoryColumn;
          mapping.yAxis = bestValueColumn;
          mapping.valueFormat = getFmt(bestValueColumn);
          console.log(`Mapped ${cats.length} categories with ${groups.length} groups`);
        } else {
          console.log("No grouping dimension, using multiple measures");
          // For measures like UNIT_SELLING_PRICE and TOTAL_QUANTITY_SOLD
          const measures = [bestValueColumn, ...secondaryMeasures];
          const uniqueCategories = getUnique(bestCategoryColumn);

          mapping.series = measures.map(m => ({
            name: m,
            type: 'bar',
            data: uniqueCategories.map(cat => {
              // Get all rows for this category and sum up the values
              const totalValue = data
                .filter(r => r[bestCategoryColumn] === cat)
                .reduce((sum, r) => sum + safeNumber(r[m]), 0);

              return { name: cat, value: totalValue };
            }),
            format: getFmt(m)
          }));
          mapping.xAxis = bestCategoryColumn;
          mapping.yAxis = 'value';
          console.log(`Mapped ${uniqueCategories.length} categories with ${measures.length} measures`);
        }
      }

      /* ▸ Multi Axis Bar Chart ───────────────────────────────────────── */
      else if (/Multi Axis Bar Chart/i.test(chartName)) {
        console.log("Mapping Multi Axis Bar Chart");
        // Pick up to 3 numeric measures (enough for most dashboards)
        const measures = [bestValueColumn, ...secondaryMeasures].slice(0, 3);
        const categories = getUnique(bestCategoryColumn);

        if (measures.length < 2 || !categories.length) {
          console.log("Need ≥2 measures and ≥1 category – skipping Multi Axis Bar Chart");
          continue;
        }

        // mapping.xAxis = bestCategoryColumn;  // categories on the X axis
        mapping.xAxis = bestCategoryColumn;   // still the field name (for tooltips)
        mapping.xValues = categories;
        mapping.yAxisFormats = measures.map(getFmt);
        mapping.yAxes = measures;            // names double as axis labels

        mapping.series = measures.map((m, idx) => ({
          name: m,
          type: 'bar',
          yAxisIndex: idx,
          format: getFmt(m),
          // data: categories.map(cat =>
          //   data
          //     .filter(r => r[bestCategoryColumn] === cat)
          //     .reduce((s, r) => s + safeNumber(r[m]), 0)
          // )
          data: categories.map(cat => ({
            name: cat,                                         // label for this bar
            value: data
              .filter(r => r[bestCategoryColumn] === cat)
              .reduce((s, r) => s + safeNumber(r[m]), 0)
          }))
        }));

        console.log(
          `Multi Axis Bar Chart: ${categories.length} cats × ${measures.length} measures`
        );
      }


      /*  ▸ Radar  */
      else if (/Radar Chart/i.test(chartName)) {
        console.log("Mapping Radar Chart");
        /* 1️⃣  pick numeric columns that are NOT all‑null              */
        const axes = numericCols.filter(c =>
          data.some(r => r[c] != null && !Number.isNaN(r[c])));
        if (axes.length < 3) {
          console.log("Not enough numeric columns for Radar Chart, skipping");
          continue;
        }

        /* 2️⃣  compute max per axis (for indicator scaling)            */
        const maxPerAxis = axes.map(a =>
          Math.max(...data.map(r => safeNumber(r[a]))) || 1);

        /* 3️⃣  build ECharts‑friendly structure                        */
        mapping.indicator = axes.map((a, i) => ({
          name: a,
          max: maxPerAxis[i] * 1.1                // add 10 % head‑room
        }));

        mapping.series = data.map(r => ({
          name: String(r[bestCategoryColumn] ?? 'Series'),
          value: axes.map(a => safeNumber(r[a]))
        }));
        mapping.valueFormat = axes.map(getFmt);

        /* keep a flat list of axis names too (optional) */
        mapping.categories = axes;
        console.log(`Radar Chart: ${axes.length} axes, ${mapping.series.length} series`);
      }

      // 2. Add implementation for Mixed Chart
      else if (/Mixed Chart/i.test(chartName)) {
        console.log("Mapping Mixed Chart");

        // For mixed chart, we need a line series and a bar series
        // Usually we want to plot two related but different metrics
        const lineMetric = bestValueColumn;
        const barMetric = secondaryMeasures[0] || bestValueColumn;

        const categories = getUnique(bestCategoryColumn);
        if (!categories.length) {
          console.log("No categories found for Mixed Chart, skipping");
          continue;
        }

        // Sort categories if they look like dates
        const sortedCategories = [...categories].sort((a, b) => {
          const da = new Date(a), db = new Date(b);
          return (!isNaN(da) && !isNaN(db)) ? da - db
            : String(a).localeCompare(String(b));
        });

        // Calculate values for each series
        const lineValues = sortedCategories.map(cat => {
          return data
            .filter(r => r[bestCategoryColumn] === cat)
            .reduce((sum, r) => sum + safeNumber(r[lineMetric]), 0);
        });

        const barValues = sortedCategories.map(cat => {
          return data
            .filter(r => r[bestCategoryColumn] === cat)
            .reduce((sum, r) => sum + safeNumber(r[barMetric]), 0);
        });

        // Structure the mapping to match frontend expectations
        mapping.xAxis = sortedCategories;
        mapping.barData = [{
          name: barMetric,
          data: barValues
        }];
        mapping.lineData = [{
          name: lineMetric,
          data: lineValues
        }];
        mapping.lineFormat = getFmt(lineMetric);         // ADD ▸
        mapping.barFormat = getFmt(barMetric);

        console.log(`Mixed Chart: Mapped ${sortedCategories.length} categories with line (${lineMetric}) and bar (${barMetric}) series`);
      }

      /*  ▸ Bubble Chart  */
      else if (/Bubble Chart/i.test(chartName)) {
        console.log("Mapping Bubble Chart");

        // We need to identify which columns will map to xAxis, yAxis, and size
        const xKey = chartStructure.xAxis || bestCategoryColumn; // x-axis could be based on the category column or explicitly set
        const yKey = chartStructure.yAxis || bestValueColumn; // y-axis could be the best value column
        const sizeKey = chartStructure.size || bestValueColumn; // size of bubbles, could also be another column

        const agg = aggregateByCategory(xKey, yKey);
        if (!agg.categories.length) {
          console.log("No categories found for Bubble Chart, skipping");
          continue;
        }

        // Create series based on the aggregation of values
        const seriesData = agg.categories.map((cat, i) => {
          return {
            name: cat,
            data: agg.values.map((value, j) => {
              return [agg.categories[j], value, safeNumber(data.find(r => r[xKey] === cat)[sizeKey] || 1)];
            })
          };
        });

        // Mapping structure for Bubble Chart
        mapping.size = sizeKey;
        mapping.xAxis = xKey;
        mapping.yAxis = yKey;
        mapping.series = seriesData;
        mapping.valueFormat = getFmt(yKey);
        console.log(`Mapped ${agg.categories.length} categories for Bubble Chart`);
      }

      // More chart types would be added here as per the original mapping logic...

      chart_type_mappings.push({
        chart_type: chartName,
        chart_name: `${'bestValueColumn'} by ${'bestCategoryColumn'}`,
        mapping
      });

      chart_types.push(chartName);
    }

    console.log("Mapped charts to data successfully.");

    // 6) Combine and return final result
    console.log(`getChartTypeMappingsandInsights finished in ${Date.now() - startTime}ms`);

    return res.json({
      insights: insightsResult.insights,
      chart_types: chart_types.slice(0, 3),
      chart_type_mappings: chart_type_mappings.slice(0, 3)
    });

  } catch (err) {
    console.error("Error in getChartTypeMappingsandInsights:", err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
};








/////////////////////////////////////////////////
/*───────────────────────────────────────────────────────────────────────────────┐
│  COMPLETE FUNCTIONS (13 MAY 2025)     │
└──────────────────────────────────────────────────────────────────────────────*/
/////////////////////////////////////////////


exports.askQuestionForSnowflake = async (req, res) => {
  const startTime = Date.now();
  const { question, dashboardId, queryInput } = req.body;
  const accountId = "ZJUGMNH-YCB30392";
  const username = "YOGESHRAIDE";

  try {
    // 1) Load dashboard config & chart metadata in parallel
    const dashboardData = await getDomoDatasetId(dashboardId);
    const { dataset, schema_name, tables_name, query_prompt: queryPrompt } = dashboardData;

    // 2) Connect & set context
    const conn = await exports.createSnowflakeConnection(accountId, username);
    await executeQuery(conn, `USE DATABASE "${dataset}"`);
    await executeQuery(conn, `USE SCHEMA "${schema_name}"`);
    let query;

    // 3) Get column info & build LLM prompt
    if (!queryInput) {
      const tableInfoQuery = `
        SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = '${tables_name}'
          AND TABLE_SCHEMA = '${schema_name}'
      `;
      const tableInfo = await executeQuery(conn, tableInfoQuery);

      // Group columns by table
      const groupedTableInfo = tableInfo.reduce((acc, { TABLE_NAME, COLUMN_NAME, DATA_TYPE }) => {
        acc[TABLE_NAME] = acc[TABLE_NAME] || [];
        acc[TABLE_NAME].push({ column_name: COLUMN_NAME, data_type: DATA_TYPE });
        return acc;
      }, {});

      // Build query prompt
      const queryPromptFinal = `You are a Snowflake SQL expert. Generate an optimized SQL query that answers:
        "${question}"
        Using this schema:
        ${JSON.stringify(groupedTableInfo, null, 2)}
        Guidelines:
        ${queryPrompt || `- Use table/column descriptions
        - Only apply relevant instructions
        Respond ONLY with: {"query":"SELECT ... "}`}`;

      // 4) Generate SQL
      const queryResp = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: queryPromptFinal }],
        tools: [
          {
            type: "function",
            function: {
              name: "return_sql_query",
              description: "Returns a SQL query based on the provided table schema and question.",
              parameters: {
                type: "object",
                properties: {
                  query: {
                    type: "string",
                    description: "The generated SQL query to answer the given question."
                  }
                },
                required: ["query"]
              }
            }
          }
        ],
        tool_choice: { type: "function", function: { name: "return_sql_query" } },
        temperature: 0.1,
        top_p: 0.95,
        frequency_penalty: 0,
        presence_penalty: 0.1,
        max_tokens: 16000
      });

      query = JSON.parse(queryResp.choices[0].message.tool_calls[0].function.arguments).query;

    } else {
      query = queryInput;
    }

    // 5) Execute SQL & filter out any "all null" rows
    const rawResults = await executeQuery(conn, query);
    const filtered = rawResults.filter(row =>
      Object.values(row).some(val => val != null)
    );
    const processedResults = filtered.slice(0, 1000);

    // 6) Build the Domo-style payload from processedResults
    const domoResult = {
      columns: Object.keys(processedResults[0] || {}).map(name => ({ name })),
      rows: processedResults.map(row => Object.values(row))
    };

    // 7) Define the column semantics - backend only cares about business meaning
    if (domoResult.columns && domoResult.columns.length > 0) {
      const monetaryTerms = [
        'sales', 'revenue', 'profit', 'margin', , 'target', 'income', 'cost', 'expense', 'budget', 'amount', 'price', 'value', 'commission',
        'discount', 'payment', 'billing', 'invoice', 'salary', 'wage', 'compensation', 'fee', 'charge'
      ];

      const containsAny = (str, keywords) => keywords.some(keyword => str.includes(keyword));

      domoResult.columns = domoResult.columns.map((column) => {
        const name = column.name.toLowerCase();

        // SEMANTIC TYPE 1: MONETARY VALUES
        const isMonetaryValue =
          monetaryTerms.some(term =>
            name.endsWith(term) || name.endsWith(`_${term}`)
          ) ||
          (containsAny(name, monetaryTerms) &&
            !name.startsWith('sales_year') &&
            !name.startsWith('sales_quarter') &&
            !name.startsWith('sales_month') &&
            !name.startsWith('sales_week') &&
            !name.startsWith('sales_day'));

        // SEMANTIC TYPE 2: PERCENTAGE VALUES
        const isPercentageValue = containsAny(name, [
          'percent', 'pct', 'rate', 'ratio', 'growth', 'change',
          'score', 'achieved', 'target percentage', 'completion', 'efficiency'
        ]);

        if (isMonetaryValue) {
          return { ...column, format: "$" };  // Ensure monetary value is formatted as $
        } else if (isPercentageValue) {
          return { ...column, format: "%" };  // Ensure percentage values are formatted as %
        }

        return column;
      });
    }

    console.log(`askQuestionForSnowflake finished in ${Date.now() - startTime}ms`);
    console.log("RESULTS", domoResult);
    return res.json({ domoResult, query });

  } catch (err) {
    console.error("Error in askQuestionForSnowflake:", err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
};

/*───────────────────────────────────────────────────────────────────────────────┐
│  getChartTypeMappingsandInsights – (13 MAY 2025)     │
└──────────────────────────────────────────────────────────────────────────────*/
exports.getChartTypeMappingsandInsights = async (req, res) => {
  console.log("Starting getChartTypeMappingsandInsights function");
  const startTime = Date.now();
  const { question, dashboardId, responseData } = req.body;
  console.log(`Input: question="${question}", dashboardId=${dashboardId}`);

  /*────────────────── 0) validate responseData ───────────────────────────────*/
  if (
    !responseData ||
    !Array.isArray(responseData.columns) ||
    !Array.isArray(responseData.rows)
  ) {
    console.error("Invalid responseData format");
    return res.status(400).json({
      error:
        "Invalid responseData format. Expected { columns:[{name}], rows:[[...]] }"
    });
  }

  console.log(
    `Data validation passed: ${responseData.columns.length} columns, ${responseData.rows.length} rows`
  );

  const { columns, rows } = responseData;

  /*──── format lookup ($ / %) ────────────────────────────────────────────────*/
  const columnFormats = columns.reduce((m, c) => {
    if (c.format) m[c.name] = c.format;
    return m;
  }, {});
  const getFmt = col => columnFormats[col];

  /* rows ➜ array-of-objects --------------------------------------------------*/
  const data = rows.map(r =>
    columns.reduce((o, col, i) => ((o[col.name] = r[i]), o), {})
  );
  console.log(`Transformed data into object format: ${data.length} rows`);

  /*────────────────── 1) fetch chart types / dashboard prompts ──────────────*/
  console.log("Fetching chart types and dashboard data from database");
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  let chartTypes = [];
  let dashboardData = {};

  try {
    const [rows] = await connection
      .promise()
      .query(
        "SELECT chart_name, chart_category, chart_structure FROM chart_types"
      );
    chartTypes = rows;
    console.log(`Retrieved ${chartTypes.length} chart types from database`);

    if (dashboardId) {
      const [dashboardRows] = await connection
        .promise()
        .query(
          "SELECT graph_prompt, summary_prompt FROM dashboard_and_asset_info WHERE id = ?",
          [dashboardId]
        );
      dashboardData = dashboardRows[0] || {};
      console.log(`Retrieved dashboard data for ID ${dashboardId}`);
    }
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
    console.log("Database connection closed");
  }

  const {
    graph_prompt: graphPrompt = "",
    summary_prompt: summaryPrompt = ""
  } = dashboardData;

  /*────────────────── 2) type-detection helpers ─────────────────────────────*/
  const cols = Object.keys(data[0]);
  console.log(`Analyzing ${cols.length} columns for type detection`);

  const uniqSize = c => new Set(data.map(r => r[c]).filter(v => v != null)).size;
  const LOW_CARD = Math.ceil(data.length * 0.2);

  const numericCols = cols.filter(c =>
    data.some(
      r =>
        typeof r[c] === "number" ||
        (!isNaN(parseFloat(r[c])) && r[c] !== null && r[c] !== "")
    )
  );

  const isYearColName = c => /(^|_)year(s)?$/i.test(c) || /\byear\b/i.test(c);

  /* ★ TIME helpers */
  const isMonthColName = c => /(^|_)month(s)?$/i.test(c) || /\bmonth\b/i.test(c);
  const isQuarterColName = c => /(^|_)qtr|quarter(s)?$/i.test(c);
  const isWeekColName = c => /(^|_)week(s)?$/i.test(c) || /\bweek\b/i.test(c);
  const isDayColName = c => /(^|_)day(s)?$/i.test(c) || /\bday\b/i.test(c);

  const isYear = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= LOW_CARD &&
    (isYearColName(c) ||
      data.every(
        r =>
          Number.isInteger(r[c]) &&
          r[c] >= 1900 &&
          r[c] <= new Date().getFullYear() + 1
      ));

  const isMonth = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 12 &&
    (isMonthColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 12));

  const isQuarter = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 4 &&
    (isQuarterColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 4));

  const isWeek = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 53 &&
    (isWeekColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 53));

  const isDay = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 31 &&
    (isDayColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 31));

  const isTimeNumeric = c => isYear(c) || isMonth(c) || isQuarter(c) || isWeek(c) || isDay(c);

  const dateCols = cols
    .filter(c =>
      data.some(
        r =>
          r[c] instanceof Date ||
          (typeof r[c] === "string" && !isNaN(Date.parse(r[c])))
      )
    )
    .concat(numericCols.filter(isTimeNumeric));

  console.log(`Detected ${dateCols.length} date columns: ${dateCols.join(", ")}`);

  const stringCols = cols.filter(c =>
    data.some(r => typeof r[c] === "string" && r[c] !== null)
  );
  console.log(
    `Detected ${numericCols.length} numeric columns: ${numericCols.join(", ")}`
  );
  console.log(
    `Detected ${stringCols.length} string columns: ${stringCols.join(", ")}`
  );

  const looksNumericId = c =>
    numericCols.includes(c) && /(^id_?|_?id$)/i.test(c);

  const measureRe =
    /total|sum|amount|quantity|qty|sales|revenue|profit|cost|price|target|count$/i;
  let measureCols = numericCols.filter(
    c => !isTimeNumeric(c) && uniqSize(c) > LOW_CARD
  );
  if (!measureCols.length)
    measureCols = numericCols.filter(c => measureRe.test(c) && !isTimeNumeric(c));
  if (!measureCols.length)
    measureCols = numericCols.filter(c => !isTimeNumeric(c)) || numericCols;

  const profitRe = /margin|profit|net/i;
  measureCols.sort((a, b) => profitRe.test(b) - profitRe.test(a));

  const bestValueColumn = measureCols[0] || cols[0];
  console.log(`Selected best value column: ${bestValueColumn}`);

  const dimRe =
    /name|category|type|region|country|segment|date|year|month|quarter|day|rep/i;
  let dimensionCols = [...stringCols, ...dateCols].filter(c => dimRe.test(c));
  if (!dimensionCols.length) dimensionCols = [...stringCols, ...dateCols];
  if (!dimensionCols.length && numericCols.length)
    dimensionCols = numericCols.filter(c => !looksNumericId(c));
  console.log(`Identified dimension columns: ${dimensionCols.join(", ")}`);

  const bestCategoryColumn =
    dimensionCols[0] || cols.find(c => c !== bestValueColumn) || cols[0];
  console.log(`Selected best category column: ${bestCategoryColumn}`);

  const secondaryDimensions = dimensionCols.filter(c => c !== bestCategoryColumn);
  const secondaryMeasures = numericCols.filter(
    c => c !== bestValueColumn && !isTimeNumeric(c)
  );
  console.log(`Secondary dimensions: ${secondaryDimensions.join(", ")}`);
  console.log(`Secondary measures: ${secondaryMeasures.join(", ")}`);

  /* complexity  magnitude profiles -----------------------------------------*/
  const MANY_CATS = 15;
  const MANY_METRIC = 3;
  const needsComplex =
    dimensionCols.some(c => uniqSize(c) > MANY_CATS) ||
    numericCols.filter(c => !isTimeNumeric(c)).length > MANY_METRIC;
  const complexityHint = needsComplex ? "complex" : "simple";

  // ⚡ NEW: use *all* non-temporal numeric columns
  const metricCols = numericCols.filter(c => !isTimeNumeric(c));
  const magnitudeProfile = metricCols.reduce((out, col) => {
    const vals = data.map(r => +r[col]).filter(Number.isFinite);
    const max = Math.max(...vals, 0);
    const min = Math.min(...vals, 0);
    out[col] = {
      digits_max: String(Math.floor(Math.abs(max))).length,
      digits_min: String(Math.floor(Math.abs(min))).length,
      order_span:
        Math.log10(max || 1) - Math.log10(Math.max(Math.abs(min) || 1, 1))
    };
    return out;
  }, {});

  /* helpers (v2.8) ----------------------------------------------------------*/
  const digitLen = n => String(Math.floor(Math.abs(n))).length;
  const digits = c =>
    magnitudeProfile[c]?.digits_max ??
    digitLen(
      Math.max(...data.map(r => + r[c]).filter(Number.isFinite), 0)
    );

  /*────────────────── 3) OpenAI – insights prompt & call ────────────────────*/
  const llmPrompt = `As a Business Analyst, analyze this dataset (${cols.length} cols × ${data.length} rows):
${JSON.stringify(data, null, 2)}
and the question asked : "${question}". Provide deep actionable insights supported by appropriate data which can help the business.

Guidelines:
- Start with "Based on provided data, "
- Include actual numerical values

${graphPrompt ? `\nChart instructions: ${graphPrompt}` : ""}
${summaryPrompt ? `\nAnalysis instructions: ${summaryPrompt}` : ""}

Respond **ONLY** with JSON:
{ "insights": [string,…] }`;

  const insightsTool = [
    {
      type: "function",
      function: {
        name: "generate_insights",
        description: "Generate analytical insights",
        parameters: {
          type: "object",
          properties: {
            insights: { type: "array", items: { type: "string" } }
          },
          required: ["insights"]
        }
      }
    }
  ];

  console.log("Calling OpenAI for insights and chart suggestions");
  const insightsResp = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: llmPrompt }],
    tools: insightsTool,
    tool_choice: { type: "function", function: { name: "generate_insights" } },
    temperature: 0.2,
    max_tokens: 16000
  });

  const toolCall = insightsResp.choices[0].message.tool_calls?.[0];
  let insightsResult = { insights: [] };
  try {
    if (toolCall?.function?.arguments) {
      insightsResult = JSON.parse(toolCall.function.arguments);
      console.log(
        `Retrieved ${insightsResult.insights.length} insights from OpenAI`
      );
    }
  } catch (error) {
    console.error("Failed to parse OpenAI response:", error);
  }

  /*────────────────── 4) OpenAI – chart-selection prompt & call ─────────────*/
  console.log("Building prompt for chart type selection");
  const chartList = chartTypes
    .map(t => `- ${t.chart_name}: ${t.chart_structure}`)
    .join("\n");

  const chartSelectionPrompt = `
You are a senior data-viz consultant.
Business question: "${question}"
Complexity hint: "${complexityHint}"
Measure count: ${measureCols.length}

Magnitude profile:
${JSON.stringify(magnitudeProfile, null, 2)}

Available chart types:
${chartList}

Rules:
1. Return 1-3 chart names as JSON → {"charts":[ "...", ... ]}
2. NEVER plot two numeric series on the same axis when their "order_span"
   differs by 3 or more digits.
3. Prefer simple single-axis charts when measure count = 1.
4. Prefer comparative / multi-series charts when measure count ≥ 2.
`;

  const chooseTool = [
    {
      type: "function",
      function: {
        name: "pick_charts",
        description: "Select 1-3 chart names for the given dataset",
        parameters: {
          type: "object",
          properties: { charts: { type: "array", items: { type: "string" } } },
          required: ["charts"]
        }
      }
    }
  ];

  console.log("Calling OpenAI for chart type selection");
  const chartSelectionResp = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: chartSelectionPrompt }],
    tools: chooseTool,
    tool_choice: { type: "function", function: { name: "pick_charts" } },
    temperature: 0.3,
    max_tokens: 400
  });

  const chartToolCall = chartSelectionResp.choices[0].message.tool_calls?.[0];
  const validChartNames = chartTypes.map(t => t.chart_name);
  let aiChoices = [];
  try {
    if (chartToolCall?.function?.arguments) {
      aiChoices = JSON.parse(chartToolCall.function.arguments).charts || [];
    }
  } catch (_) { }
  aiChoices = aiChoices.filter(p => validChartNames.includes(p)).slice(0, 4);
  console.log(`AI selected chart types: ${aiChoices.join(", ")}`);

  /*──────── RULE-A: filter by single vs multi-measure ─────────────────────────*/
  const SINGLE_SERIES_CHARTS = new Set([
    "Vertical Column Chart",
    "Horizontal Bar Chart",
    "Basic Line Chart",
    "Pie Chart",
  ]);
  const MULTI_SERIES_CHARTS = new Set([
    "Vertical Grouped Bar Chart",
    "Multi Axis Bar Chart",
    "Mixed Chart",
    "Horizontal Grouped Bar Chart",
  ]);

  if (measureCols.length === 1) {
    aiChoices = aiChoices.filter(c => SINGLE_SERIES_CHARTS.has(c));
  } else {
    aiChoices = aiChoices.filter(c => MULTI_SERIES_CHARTS.has(c));
  }
  console.log(
    `Post-filter by measure count (${measureCols.length}): ${aiChoices.join(", ")}`
  );



  /*──────── RULE-B: drop singular bar/column if grouped present ──────────────*/
  if (aiChoices.some(c => /Grouped Bar Chart/i.test(c))) {
    aiChoices = aiChoices.filter(
      c => !/^(Vertical Column Chart|Horizontal Bar Chart)$/i.test(c)
    );
    console.log(
      "Dropped singular bar/column charts because a Grouped Bar Chart is present"
    );
  }

  /*──────── RULE-C: promote Multi-Axis to first slot ─────────────────────────*/
  if (aiChoices.includes("Multi Axis Bar Chart")) {
    aiChoices = [
      "Multi Axis Bar Chart",
      ...aiChoices.filter(c => c !== "Multi Axis Bar Chart")
    ];
    console.log("Re-ordered list so Multi Axis Bar Chart is first");
  }

  /*──────── clash-gap check (order-of-magnitude) ─────────────────────────────*/
  // const tooWideGap = (a, b) => {
  //   const gap = Math.abs(
  //     (magnitudeProfile[a]?.digits_max || 0) -
  //     (magnitudeProfile[b]?.digits_max || 0)
  //   );
  //   return gap >= 3;
  // };

  const tooWideGap = (a, b, threshold = 3) =>
    Math.abs(digits(a) - digits(b)) >= threshold;

  /* ★ v2.7 – helper classifiers */
  const isPercent = c => getFmt(c) === "%";
  const isCurrency = c => getFmt(c) === "$";
  // const digits = c => magnitudeProfile[c]?.digits_max || 0;

  const maxGapBetween = cols =>
    Math.max(
      ...cols.flatMap((a, i) =>
        cols.slice(i + 1).map(b => Math.abs(digits(a) - digits(b)))
      )
    );


  // if (aiChoices.includes("Vertical Grouped Bar Chart")) {
  //   const m0 = bestValueColumn;
  //   const m1 = secondaryMeasures[0];
  //   if (m1 && tooWideGap(m0, m1)) {
  //     console.log(
  //       "Dropping Vertical Grouped Bar Chart – measures on different scales"
  //     );
  //     aiChoices = aiChoices.filter(c => c !== "Vertical Grouped Bar Chart");
  //   }
  // }

  if (aiChoices.includes("Vertical Grouped Bar Chart")) {
    // Compare only measures that share the *same* format as the primary
    const peerMeasures = [bestValueColumn, ...secondaryMeasures]
      .filter(m => getFmt(m) === getFmt(bestValueColumn));

    if (peerMeasures.length < 2 ||
      (peerMeasures.length >= 2 && tooWideGap(peerMeasures[0], peerMeasures[1]))) {
      console.log(
        "Dropping Vertical Grouped Bar Chart – peer measures differ in scale"
      );
      aiChoices = aiChoices.filter(c => c !== "Vertical Grouped Bar Chart");
    }
  }

  /* ★ v2.7 – decide preferred comparative chart */
  let preferMultiAxis = false;
  let preferMixed = false;   // bar+line

  if (measureCols.length >= 3) {
    preferMultiAxis = true;
  } else if (measureCols.length === 2) {
    const [m0, m1] = measureCols;
    const gap = Math.abs(digits(m0) - digits(m1));

    if (isPercent(m0) || isPercent(m1)) {
      preferMixed = true;            // $, % → Mixed
    } else if (gap >= 3) {
      preferMultiAxis = true;        // big gap between two non-% measures
    }
  }

  /* inject our preference */
  if (preferMixed) {
    if (!aiChoices.includes("Mixed Chart"))
      aiChoices.unshift("Mixed Chart");
    console.log("Added Mixed Chart for $ + % combination");

  } else if (preferMultiAxis) {
    if (!aiChoices.includes("Multi Axis Bar Chart"))
      aiChoices.unshift("Multi Axis Bar Chart");
    console.log("Added/kept Multi Axis Bar Chart due to 3+ measures or big gap");
  } else if (!preferMixed) {
    /* favour grouped bar */
    if (!aiChoices.includes("Vertical Grouped Bar Chart"))
      aiChoices.unshift("Vertical Grouped Bar Chart");
    console.log("Using Grouped Bar Chart – measures on similar scale");
  }


  /*──────── early exit if nothing left ───────────────────────────────────────*/
  if (!aiChoices.length) {
    console.log("No valid chart types after rule-filters");
    return res.json({
      insights: insightsResult.insights || [],
      chart_types: [],
      chart_type_mappings: []
    });
  }
  /*────────────────── 5) utility helpers for mapping ─────────────────────────*/
  const safeNumber = v => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };

  const countLikeRe = /_?count$/i;
  const priceLikeRe = /price|unit.*price|rate|percent(age)?|cost/i;

  const aggregateByCategory = (
    catCol,
    valCol,
    useAvg = false,
    useCount = false
  ) => {
    const sum = {},
      cnt = {};
    data.forEach(r => {
      const k = r[catCol];
      if (k == null) return;
      if (useCount) sum[k] = (sum[k] || 0) + 1;
      else sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
      cnt[k] = (cnt[k] || 0) + 1;
    });
    return {
      categories: Object.keys(sum),
      values: Object.keys(sum).map(k => (useAvg ? sum[k] / cnt[k] : sum[k]))
    };
  };

  const getUnique = col =>
    [...new Set(data.map(r => r[col]).filter(v => v != null))].sort();

  const parseStruct = s => {
    try {
      return typeof s === "string" ? JSON.parse(s) : s;
    } catch {
      return {};
    }
  };

  /*────────────────── 6) build chart mappings ───────────────*/
  console.log("Starting chart mapping process");
  const chart_types = [];
  const chart_type_mappings = [];

  for (const cTypeObj of chartTypes) {
    if (!aiChoices.includes(cTypeObj.chart_name)) continue;
    console.log(
      `Processing chart mapping for: ${cTypeObj.chart_name}`
    );

    const chartName = cTypeObj.chart_name;
    const chartStructure = parseStruct(cTypeObj.chart_structure);
    const mapping = {};

    /* ▸ Horizontal Bar Chart */
    if (/Horizontal Bar Chart/i.test(chartName)) {
      console.log("Mapping Horizontal Bar Chart");
      const catKey =
        chartStructure.yAxis === "category" ? bestCategoryColumn : bestValueColumn;
      const valKey =
        chartStructure.xAxis === "value" ? bestValueColumn : bestCategoryColumn;
      const agg = aggregateByCategory(
        catKey,
        valKey,
        priceLikeRe.test(valKey),
        countLikeRe.test(valKey)
      );
      if (!agg.categories.length) continue;
      Object.assign(mapping, {
        xAxis: valKey,
        yAxis: catKey,
        xValues: agg.values,
        yValues: agg.categories,
        valueFormat: getFmt(valKey)
      });
      console.log(`Mapped ${agg.categories.length} categories for Horizontal Bar Chart`);
    }

    /* ▸ Vertical Column Chart */
    else if (/Vertical Column Chart/i.test(chartName)) {
      console.log("Mapping Vertical Column Chart");
      const catKey =
        chartStructure.xAxis === "category" ? bestCategoryColumn : bestValueColumn;
      const valKey =
        chartStructure.yAxis === "value" ? bestValueColumn : bestCategoryColumn;
      const agg = aggregateByCategory(
        catKey,
        valKey,
        priceLikeRe.test(valKey),
        countLikeRe.test(valKey)
      );
      if (!agg.categories.length) continue;
      Object.assign(mapping, {
        xAxis: catKey,
        yAxis: valKey,
        xValues: agg.categories,
        yValues: agg.values,
        valueFormat: getFmt(valKey)
      });
      console.log(`Mapped ${agg.categories.length} categories for Vertical Column Chart`);
    }

    /* ▸ Vertical Grouped Bar Chart */
    else if (/Vertical Grouped Bar Chart/i.test(chartName)) {
      console.log("Mapping Vertical Grouped Bar Chart");
      let groupingDim = secondaryDimensions.find(
        c => stringCols.includes(c) || dateCols.includes(c)
      );
      if (groupingDim) {
        const key = r => `${r[bestCategoryColumn]}|${r[groupingDim]}`;
        if (new Set(data.map(key)).size === data.length) groupingDim = null;
      }
      if (groupingDim) {
        const cats = getUnique(bestCategoryColumn);
        const groups = getUnique(groupingDim);
        mapping.series = groups.map(g => ({
          name: String(g),
          type: "bar",
          data: cats.map(cat =>
            data
              .filter(
                r => r[bestCategoryColumn] === cat && r[groupingDim] === g
              )
              .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
          ),
          format: getFmt(bestValueColumn)
        }));
        mapping.xAxis = bestCategoryColumn;
        mapping.yAxis = bestValueColumn;
        mapping.valueFormat = getFmt(bestValueColumn);
        console.log(`Mapped ${cats.length} categories with ${groups.length} groups`);
      } else {
        // const measures = [bestValueColumn, ...secondaryMeasures];
        // plot only measures that share the format with the first one
        const measures = [bestValueColumn, ...secondaryMeasures]
          .filter(m => getFmt(m) === getFmt(bestValueColumn));
        const uniqueCategories = getUnique(bestCategoryColumn);

        mapping.series = measures.map(m => ({
          name: m,
          type: "bar",
          data: uniqueCategories.map(cat => {
            const totalValue = data
              .filter(r => r[bestCategoryColumn] === cat)
              .reduce((sum, r) => sum + safeNumber(r[m]), 0);
            return { name: cat, value: totalValue };
          }),
          format: getFmt(m)
        }));
        mapping.xAxis = bestCategoryColumn;
        mapping.yAxis = "value";
        console.log(
          `Mapped ${uniqueCategories.length} categories with ${measures.length} measures`
        );
      }
    }

    /* ▸ Multi Axis Bar Chart */
    else if (/Multi Axis Bar Chart/i.test(chartName)) {
      console.log("Mapping Multi Axis Bar Chart");
      const measures = [bestValueColumn, ...secondaryMeasures].slice(0, 3);
      const categories = getUnique(bestCategoryColumn);

      if (measures.length < 2 || !categories.length) continue;

      mapping.xAxis = bestCategoryColumn;
      mapping.xValues = categories;
      mapping.yAxisFormats = measures.map(getFmt);
      mapping.yAxes = measures;

      mapping.series = measures.map((m, idx) => ({
        name: m,
        type: "bar",
        yAxisIndex: idx,
        format: getFmt(m),
        data: categories.map(cat => ({
          name: cat,
          value: data
            .filter(r => r[bestCategoryColumn] === cat)
            .reduce((s, r) => s + safeNumber(r[m]), 0)
        }))
      }));
      console.log(
        `Multi Axis Bar Chart: ${categories.length} cats × ${measures.length} measures`
      );
    }

    /* ▸ Mixed Chart (Bar + Line) */
    else if (/Mixed Chart/i.test(chartName)) {
      console.log("Mapping Mixed Chart");
      const barMetric = secondaryMeasures[0] || bestValueColumn;
      const lineMetric1 = bestValueColumn;
      const lineMetric2 = secondaryMeasures[1]; // optional second line

      const categories = getUnique(bestCategoryColumn);
      if (!categories.length) continue;

      const sortCats = cats =>
        [...cats].sort((a, b) => {
          const da = new Date(a), db = new Date(b);
          return !isNaN(da) && !isNaN(db)
            ? da - db
            : String(a).localeCompare(String(b));
        });
      const xCats = sortCats(categories);

      const sumFor = (cat, metric) =>
        data
          .filter(r => r[bestCategoryColumn] === cat)
          .reduce((s, r) => s + safeNumber(r[metric]), 0);

      const barValues = xCats.map(cat => sumFor(cat, barMetric));
      const lineValues1 = xCats.map(cat => sumFor(cat, lineMetric1));
      const lineValues2 = lineMetric2 ? xCats.map(cat => sumFor(cat, lineMetric2)) : null;

      mapping.xAxis = xCats;
      mapping.barData = [{ name: barMetric, data: barValues, format: getFmt(barMetric) }];
      mapping.lineData = [
        { name: lineMetric1, data: lineValues1, format: getFmt(lineMetric1) }
      ];
      if (lineValues2) mapping.lineData.push({
        name: lineMetric2,
        data: lineValues2,
        format: getFmt(lineMetric2)
      });
      mapping.barFormat = getFmt(barMetric);
      mapping.lineFormat = [getFmt(lineMetric1), lineMetric2 && getFmt(lineMetric2)].filter(Boolean);

      console.log(
        `Mixed Chart: ${xCats.length} categories | bars:${barMetric} | lines:${[lineMetric1, lineMetric2].filter(Boolean).join(", ")}`
      );
    }

    /* ▸ Basic Line Chart */
    else if (/Basic Line Chart/i.test(chartName)) {
      console.log("Mapping Basic Line Chart");
      const agg = aggregateByCategory(bestCategoryColumn, bestValueColumn);
      if (!agg.categories.length) continue;
      const sorted = agg.categories
        .map((c, i) => ({ c, v: agg.values[i] }))
        .sort((a, b) => {
          const da = new Date(a.c);
          const db = new Date(b.c);
          return !isNaN(da) && !isNaN(db)
            ? da - db
            : String(a.c).localeCompare(String(b.c));
        });
      Object.assign(mapping, {
        xAxis: bestCategoryColumn,
        yAxis: bestValueColumn,
        xValues: sorted.map(o => o.c),
        yValues: sorted.map(o => o.v),
        valueFormat: getFmt(bestValueColumn)
      });
      console.log(`Mapped ${sorted.length} points for Basic Line Chart`);
    }

    /* ▸ Pie Chart */
    else if (/Pie Chart/i.test(chartName)) {
      console.log("Mapping Pie Chart");
      const agg = aggregateByCategory(bestCategoryColumn, bestValueColumn);
      if (!agg.categories.length) continue;
      mapping.data = agg.categories
        .map((n, i) => ({ name: n, value: agg.values[i] }))
        .sort((a, b) => b.value - a.value);
      mapping.valueFormat = getFmt(bestValueColumn);
      console.log(`Mapped ${mapping.data.length} segments for Pie Chart`);
    }


    /* ▸ Horizontal Grouped Bar Chart */
    else if (/Horizontal Grouped Bar Chart/i.test(chartName)) {
      console.log("Mapping Horizontal Grouped Bar Chart");
      let groupingDim = secondaryDimensions.find(
        c => stringCols.includes(c) || dateCols.includes(c)
      );
      if (groupingDim) {
        const key = r => `${r[bestCategoryColumn]}|${r[groupingDim]}`;
        if (new Set(data.map(key)).size === data.length) groupingDim = null;
      }
      if (groupingDim) {
        const cats = getUnique(bestCategoryColumn);
        const groups = getUnique(groupingDim);
        mapping.series = groups.map(g => ({
          name: String(g),
          type: "bar",
          data: cats.map(cat =>
            data
              .filter(
                r => r[bestCategoryColumn] === cat && r[groupingDim] === g
              )
              .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
          ),
          format: getFmt(bestValueColumn)
        }));
        mapping.yAxis = bestCategoryColumn;
        mapping.xAxis = bestValueColumn;
        mapping.valueFormat = getFmt(bestValueColumn);
        console.log(`Mapped ${cats.length} categories with ${groups.length} groups`);
      } else {
        // const measures = [bestValueColumn, ...secondaryMeasures];
        // plot only measures that share the format with the first one
        const measures = [bestValueColumn, ...secondaryMeasures]
          .filter(m => getFmt(m) === getFmt(bestValueColumn));
        const uniqueCategories = getUnique(bestCategoryColumn);

        mapping.series = measures.map(m => ({
          name: m,
          type: "bar",
          data: uniqueCategories.map(cat => {
            const totalValue = data
              .filter(r => r[bestCategoryColumn] === cat)
              .reduce((sum, r) => sum + safeNumber(r[m]), 0);
            return { name: cat, value: totalValue };
          }),
          format: getFmt(m)
        }));
        mapping.yAxis = bestCategoryColumn;
        mapping.xAxis = "value";
        console.log(
          `Mapped ${uniqueCategories.length} categories with ${measures.length} measures`
        );
      }
    }







    /*──────── push mapping result ────────*/
    chart_type_mappings.push({
      chart_type: chartName,
      chart_name: `${bestValueColumn} by ${bestCategoryColumn}`, // ★ bug fixed
      mapping
    });
    chart_types.push(chartName);
  }

  console.log("Mapped charts to data successfully.");
  console.log(
    `getChartTypeMappingsandInsights finished in ${Date.now() - startTime}ms`
  );


  /*────────────────── 7) return ─────────────────────────────*/
  return res.json({
    insights: insightsResult.insights,
    chart_types,
    chart_type_mappings,
    elapsedMs: Date.now() - startTime
  });
};
/*───────────────────────────────────────────────────────────────────────────────*/
