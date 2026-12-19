# LabTestInsight MCP Server (`labtestinsight-mcp`)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-bronette-labtestinsight-mcp-3045a337/badge.svg)](https://www.tensorblock.co/mcp/servers/github-bronette-labtestinsight-mcp-3045a337)


[![LabTestInsight MCP server](https://glama.ai/mcp/servers/bronette/labtestinsight-mcp/badges/score.svg)](https://glama.ai/mcp/servers/bronette/labtestinsight-mcp)

A free, open, read-only [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for comparing direct-to-consumer **self-pay Quest Diagnostics and Labcorp blood test cash prices** — with mandatory per-order draw/physician fees included at checkout.

Powered by the public CC BY 4.0 [LabTestInsight Price Index JSON API](https://labtestinsight.com/api/price-index.json) (60+ self-pay lab tests, 340+ verified price records, 16 direct-pay providers including CalaDX, JustLabs, HealthLabs, Walk-In Lab, Ulta Lab Tests, RequestATest, STDcheck, and TestWell).

- **No API key required**
- **Strictly read-only** (no accounts, no PII, no writes)
- **Honest checkout math**: adds each provider's disclosed per-order fee (`$0` to `$18`) once per order, ranks non-partners and affiliate partners strictly by lowest checkout total, and labels `affiliate_partner` + `date_recorded` on every row.

## Available Tools

| Tool | What it does |
|---|---|
| `search_lab_tests` | Search 59+ self-pay lab tests by keyword, biomarker, or alias (`a1c`, `thyroid`, `testosterone`, `apob`, `std`, `cbc`, `liver`, etc.). |
| `get_lab_test_prices` | Get every provider's verified cash price, mandatory per-order fee, all-in checkout total, audit date, and source URL for a single test. |
| `compare_lab_cart` | Calculate combined checkout totals for a multi-test bloodwork basket (`2+` tests), applying each provider's per-order fee **once** across the order and separating full-coverage from partial-coverage providers. |
| `list_lab_providers` | List all tracked direct-to-consumer lab providers, their disclosed per-order fees, test counts, review links, and affiliate status. |
| `get_dataset_info` | Return dataset version, audit dates, CC BY 4.0 license & attribution terms, methodology, and official LabTestInsight URLs. |

## Available Resources

- `labtestinsight://price-index` — Full dataset summary + all tracked lab test price ranges.
- `labtestinsight://providers` — Directory of tracked direct-pay lab providers and checkout fees.

## Installation

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "labtestinsight": {
      "command": "npx",
      "args": ["-y", "github:bronette/labtestinsight-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add labtestinsight -- npx -y github:bronette/labtestinsight-mcp
```

### Cursor / VS Code (`.cursor/mcp.json` or `.vscode/mcp.json`)

```json
{
  "mcpServers": {
    "labtestinsight": {
      "command": "npx",
      "args": ["-y", "github:bronette/labtestinsight-mcp"]
    }
  }
}
```

### Docker

```bash
docker build -t labtestinsight-mcp .
docker run --rm -i labtestinsight-mcp
```

### Run Locally From Source

```bash
npm install
npm run build
npm test
node dist/index.js
```

## Example Prompts

- *"What is the cheapest place to order a Hemoglobin A1c and Vitamin D blood test without insurance, including checkout fees?"*
- *"Compare total cart cost across Quest/Labcorp self-pay labs for CBC, CMP, Lipid Panel, A1c, and TSH."*
- *"Which direct-to-consumer lab testing sites charge $0 draw or physician fees?"*
- *"How much does a comprehensive STD panel or total testosterone test cost out of pocket?"*

## Try Online on Glama

View the [LabTestInsight MCP server listing on Glama](https://glama.ai/mcp/servers/bronette/labtestinsight-mcp) to:

- Browse the server's 5 tools and check its quality score
- Test live lab price queries online using [MCP Inspector](https://glama.ai/mcp/inspector) before installing locally

## Data Attribution & Disclosure

- **Data source:** [LabTestInsight.com Price Index](https://labtestinsight.com/price-index/) ([JSON API](https://labtestinsight.com/api/price-index.json) · [CSV](https://labtestinsight.com/price-index/lab-test-price-index.csv) · [Multi-Test Cart Calculator](https://labtestinsight.com/tools/lab-cart-calculator/)).
- **Data license:** CC BY 4.0 — cite `LabTestInsight (https://labtestinsight.com/price-index/)` when republishing or quoting prices.
- **Code license:** MIT.
- **Affiliate disclosure:** Some tracked providers (`affiliate_partner: true`) include affiliate `order_url` links through `labtestinsight.com/go/`; non-partner providers (`affiliate_partner: false`) earn `$0` and are ranked strictly alongside partners by lowest verified checkout total. Prices are audited from public provider pages with no purchase completed; always confirm final price and state eligibility before ordering.
