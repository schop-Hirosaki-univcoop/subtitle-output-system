# manual-fixes.py: convert.mjs のあとに手で直した所（ルールを入れたときに1回使ったもの）。
# padding を「V 2V」にそろえたときに、フッターの逃げや一覧の字下げだけを決めていたルールを、
# ::after の場所取りや margin に置き換える。
import sys

def edit(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old[:60])
        s = s.replace(old, new)
    open(path, "w").write(s)

def rule_sub(path, selector_line, old, new):
    s = open(path).read()
    i = s.index(selector_line)
    j = s.index("}", i)
    block = s[i:j]
    assert block.count(old) == 1, (selector_line, old)
    s = s[:i] + block.replace(old, new) + s[j:]
    open(path, "w").write(s)

edit("style.css", [
    ("html{ overflow:auto; }", "/* 字の大きさの基準はブラウザの設定（100%）に従う。rem はすべてこれが基準 */\nhtml{ overflow:auto; font-size:100%; }"),
    ("""  gap:0.5rem;
}

body.events-page{""", """  gap:0.5rem;
}

/* 画面の下に固定したフッターと重ならないように、最後に逃げの場所を置く（padding は V 2V の形にそろえるため、ここで取る） */
body.op-theme::after{
  content:"";
  flex:none;
  block-size:calc(var(--footer-clearance) + var(--footer-gap) + 4rem);
}

body.events-page{"""),
    ("html.embedded-view body.op-theme::before{ display:none; }", "html.embedded-view body.op-theme::before{ display:none; }\n/* 埋め込み表示と events 画面は、フッターの逃げの場所が要らない（フッターを出さない・画面いっぱいに使う） */\nhtml.embedded-view body.op-theme::after,\nbody.events-page::after{ display:none; }"),
])
rule_sub("style.css", "body.events-page{", "  padding:0;\n", "")
rule_sub("style.css", ".flow-main{", "padding:2rem 4rem;", "padding:0;")
def insert_after_rule(path, selector_line, text):
    s = open(path).read()
    assert s.count(selector_line) == 1, selector_line
    i = s.index(selector_line)
    j = s.index("}", i) + 1
    s = s[:j] + text + s[j:]
    open(path, "w").write(s)

insert_after_rule("style.css", "\n.flow-main{", """

.flow-main::after{
  content:"";
  flex:none;
  block-size:2rem;
}""")
rule_sub("style.css", ".dictionary-card__header{", "padding:1rem 2rem;", "padding:0;\n  /* 右上のチェックボックスと重ならないように */\n  margin-inline-end:2rem;")
rule_sub("style.css", ".loader-steps {", "padding: 0.25rem 0.5rem;", "padding: 0;\n  margin-inline-start: 1rem;")
rule_sub("style.css", "#loader-steps{", "padding:0.25rem 0.5rem;", "padding:0;\n  margin-inline-start:1rem;")
rule_sub("style.css", ".gl-faculty-preview{", "padding:0.25rem 0.5rem;", "padding:0;\n  margin-inline-start:1rem;")
rule_sub("style.css", ".gl-faculty-option-children{", "padding:0.25rem 0.5rem;", "padding:0;\n  margin-inline-start:1rem;")
rule_sub("style.css", ".operator-embedded #op-action-panel #op-selected-info{", "padding:0.25rem 0.5rem;", "padding:0;")
edit("question-form.css", [("""  overflow:auto;
  padding:4rem 8rem;
}""", """  overflow:auto;
  padding:0;
}

/* 画面の下に固定したフッターと重ならないように、最後に逃げの場所を置く */
body.question-form-page::after,
body.question-admin-page::after{
  content:"";
  display:block;
  block-size:4rem;
}""")])

# ページの左右の余白（body の padding の左右）を、ヘッダーなどの計算に使う変数と合わせる（body は padding:1rem 2rem）
rule_sub("style.css", "body.op-theme{", "--page-pad-inline:max(2.5vw, 1rem);", "--page-pad-inline:2rem; /* body の padding の左右と同じにする（ヘッダーを左の端に付けるのに使う） */")
