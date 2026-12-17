export default {
  "writing_audit": {
    "type": "object",
    "properties": {
      "text": {
        "type": "string",
        "description": "要检查的文本内容（与 filePath 二选一）"
      },
      "filePath": {
        "type": "string",
        "description": "要检查的文本文件路径（.txt/.md；二选一）"
      },
      "profile": {
        "type": "string",
        "description": "文档类型（可选；缺省按路径自动检测，纯文本默认 unknown）",
        "enum": [
          "manuscript",
          "rebuttal",
          "cover_letter",
          "review",
          "notes",
          "unknown"
        ]
      },
      "verbose": {
        "type": "boolean",
        "description": "true 时输出每条问题的提示与修改建议（默认 false，只输出原文摘要）"
      },
      "projectResidueTerms": {
        "type": "array",
        "description": "临时追加的项目内部词表（仅本次调用生效；命中按 medium 报；持久配置见插件 config.projectResidueTerms）",
        "items": {
          "type": "string"
        }
      },
      "original": {
        "type": "string",
        "description": "v0.6/v0.8 修改前的原文。提供后开启 Scholarship Lock（数字/百分数/p 值/CI/引用/图表编号/DOI 对比，变化按 HIGH 报）+ Epistemic Lock（主张强度漂移/否定与零结果翻转/scope 边界消失）——语言润色不应改变科研事实"
      },
      "styleProfile": {
        "type": "string",
        "description": "v0.6/v1.3 Author Style Profile：作者历史风格档案 JSON（由 writing_style_profile 生成，含句长/段长节奏指纹）。提供后检测句长分布偏离（median 漂移 + std/CV 整齐度对比，v1.3）"
      },
      "journalProfile": {
        "type": "string",
        "description": "v1.6.2 Journal Profile：目标期刊写作档案 JSON（由 writing_journal_profile 生成，含章节句法/引用/epistemic fingerprint/rhetorical moves 分布）。提供后输出 section-level Journal Fit 报告与 Profile Confidence"
      }
    }
  },
  "writing_style_profile": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "作者历史论文的文件路径（.md/.tex/.txt；与 learnDir 二选一）"
      },
      "learnDir": {
        "type": "string",
        "description": "作者历史论文所在目录（递归扫描 .md/.tex/.txt 合并统计；与 filePath 二选一）"
      }
    }
  },
  "writing_journal_profile": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "目标期刊代表论文的文件路径（.md/.tex/.txt；与 learnDir 二选一）"
      },
      "learnDir": {
        "type": "string",
        "description": "目标期刊代表论文所在目录（递归扫描 .md/.tex/.txt 合并统计；与 filePath 二选一）"
      },
      "journal": {
        "type": "string",
        "description": "期刊名称（写入 profile.metadata.journal，默认 custom-journal）"
      },
      "articleType": {
        "type": "string",
        "description": "文章类型（如 research-article/review，写入 metadata.articleType）"
      },
      "discipline": {
        "type": "string",
        "description": "学科领域（写入 metadata.discipline）"
      }
    }
  },
  "writing_delivery_audit": {
    "type": "object",
    "properties": {
      "text": {
        "type": "string",
        "description": "要检查的交付物文本内容"
      },
      "surface": {
        "type": "string",
        "description": "交付物表面类型（可选，默认 unknown）",
        "enum": [
          "title",
          "heading",
          "filename",
          "comment",
          "test_name",
          "commit",
          "pr",
          "release",
          "handoff",
          "unknown"
        ]
      },
      "baseline": {
        "type": "string",
        "description": "权威基线内容（如前一个 commit、当前仓库状态）——用于基线真实性检查"
      },
      "finalState": {
        "type": "string",
        "description": "观察到的最终状态（如编辑后的代码）"
      },
      "rejectedTerms": {
        "type": "array",
        "description": "被否决上下文中的术语列表（如 [\"Toast\", \"方案A\"]）",
        "items": {
          "type": "string"
        }
      },
      "rejectedClaims": {
        "type": "array",
        "description": "被否决上下文中的主张列表（如 [\"We should use Redux\"]）",
        "items": {
          "type": "string"
        }
      },
      "verbose": {
        "type": "boolean",
        "description": "true 时输出每条问题的证据和建议（默认 false）"
      }
    }
  },
  "writing_rules": {
    "type": "object",
    "properties": {}
  },
  "writing_word_scan": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要扫描的 .docx 文件路径"
      }
    }
  },
  "writing_word_edit": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要编辑的 .docx 文件路径"
      },
      "replacements": {
        "type": "array",
        "description": "替换列表，每项包含 old 和 new",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "old": {
              "type": "string",
              "description": "要替换的原文"
            },
            "new": {
              "type": "string",
              "description": "替换后的新文本"
            }
          }
        }
      },
      "scopeConfig": {
        "type": "object",
        "description": "编辑范围（可选；不填则全文档）",
        "additionalProperties": false,
        "properties": {
          "startHeading": {
            "type": "string",
            "description": "起始标题（含）"
          },
          "endHeading": {
            "type": "string",
            "description": "结束标题（不含）"
          },
          "heading": {
            "type": "string",
            "description": "单节标题"
          },
          "startParagraph": {
            "type": "number",
            "description": "起始段落索引"
          },
          "endParagraph": {
            "type": "number",
            "description": "结束段落索引"
          }
        }
      },
      "mode": {
        "type": "string",
        "description": "编辑模式（默认 text_only）",
        "enum": [
          "text_only",
          "structural",
          "format_normalization"
        ]
      },
      "outputPath": {
        "type": "string",
        "description": "输出文件路径（可选；默认覆盖原文件）"
      }
    }
  },
  "writing_word_audit": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要审计的 .docx 文件路径"
      }
    }
  },
  "writing_word_scope_check": {
    "type": "object",
    "properties": {
      "fileBefore": {
        "type": "string",
        "description": "编辑前的 .docx 文件路径"
      },
      "fileAfter": {
        "type": "string",
        "description": "编辑后的 .docx 文件路径"
      },
      "scopeConfig": {
        "type": "object",
        "description": "预期编辑范围",
        "additionalProperties": false,
        "properties": {
          "startHeading": {
            "type": "string",
            "description": "起始标题"
          },
          "endHeading": {
            "type": "string",
            "description": "结束标题"
          }
        }
      }
    }
  },
  "writing_word_format_tables": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要格式化的 .docx 文件路径"
      },
      "outputPath": {
        "type": "string",
        "description": "输出文件路径（可选；默认覆盖原文件）"
      }
    }
  },
  "writing_word_audit_equations": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要审计的 .docx 文件路径"
      },
      "baselinePath": {
        "type": "string",
        "description": "基线 .docx 文件路径（可选，用于对比）"
      }
    }
  },
  "writing_word_package_validate": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "要验证的 .docx 文件路径"
      }
    }
  },
  "writing_word_fingerprint": {
    "type": "object",
    "properties": {
      "filePath": {
        "type": "string",
        "description": "基准稿 .docx 文件路径"
      }
    }
  }
}
