import { useEffect, useState } from 'react'
import { Drawer, Button, Space, Spin, Tag, Radio, Checkbox, Input, App as AntdApp, Divider, Collapse, Empty, theme } from 'antd'
import { ThunderboltOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons'
import { useBookStore } from '../store/useBookStore'
import { useQuizStore } from '../store/useQuizStore'
import { useSettingsStore } from '../store/useSettingsStore'
import type { Quiz, QuizType } from '@shared/types'

interface Props {
  open: boolean
  onClose: () => void
  nodeId: number | null
}

const TYPE_LABEL: Record<QuizType, string> = {
  single: '单选题',
  multiple: '多选题',
  fill: '填空题',
  short: '简答题'
}

const TYPE_COLOR: Record<QuizType, string> = {
  single: 'blue',
  multiple: 'purple',
  fill: 'orange',
  short: 'green'
}

export default function QuizModal({ open, onClose, nodeId }: Props) {
  const { currentBook } = useBookStore()
  const { quizzes, loading, generating, load, generate, answer, lastResult } = useQuizStore()
  const defaultConfigId = useSettingsStore((s) => s.defaultConfigId)
  const { message } = AntdApp.useApp()

  useEffect(() => {
    if (open && currentBook) load(currentBook.id, nodeId)
  }, [open, currentBook?.id, nodeId, load])

  const handleGenerate = async () => {
    if (!nodeId) return
    try {
      await generate(nodeId, defaultConfigId, 1)
      message.success('试题已生成')
    } catch (e) {
      message.error(`生成失败：${(e as Error).message}`)
    }
  }

  return (
    <Drawer
      title={nodeId ? '本章练习' : '全部试题'}
      open={open}
      onClose={onClose}
      width={560}
      extra={
        <Button icon={<ThunderboltOutlined />} loading={generating} onClick={handleGenerate} disabled={!nodeId}>
          生成试题
        </Button>
      }
    >
      {loading ? (
        <div className="empty-wrap"><Spin /></div>
      ) : quizzes.length === 0 ? (
        <Empty description={nodeId ? '本章暂无试题，点击「生成试题」' : '暂无试题'} />
      ) : (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          {quizzes.map((q) => (
            <QuizItem key={q.id} quiz={q} lastResult={lastResult[q.id]} onAnswer={(ans, ms) => answer(q, ans, defaultConfigId, ms)} />
          ))}
        </Space>
      )}
    </Drawer>
  )
}

function QuizItem({ quiz, lastResult, onAnswer }: { quiz: Quiz; lastResult?: { score: number; feedback: string }; onAnswer: (ans: string, ms: number | null) => void }) {
  const { token } = theme.useToken()
  const [userAns, setUserAns] = useState<string>('')
  const [submitted, setSubmitted] = useState(!!lastResult)
  const [startTime] = useState(Date.now())

  useEffect(() => {
    if (lastResult) setSubmitted(true)
  }, [lastResult])

  const submit = () => {
    if (!userAns) return
    const ms = Date.now() - startTime
    onAnswer(userAns, ms)
    setSubmitted(true)
  }

  const correct = lastResult && lastResult.score >= 0.99

  return (
    <div style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, padding: 14 }}>
      <Space size={8} style={{ marginBottom: 8 }}>
        <Tag color={TYPE_COLOR[quiz.type as QuizType]}>{TYPE_LABEL[quiz.type as QuizType]}</Tag>
        {submitted && lastResult && (
          <Tag icon={correct ? <CheckCircleOutlined /> : <CloseCircleOutlined />} color={correct ? 'success' : 'error'}>
            {Math.round(lastResult.score * 100)}分
          </Tag>
        )}
      </Space>

      <div style={{ fontWeight: 500, marginBottom: 10 }}>{quiz.question}</div>

      {quiz.type === 'single' && quiz.options && (
        <Radio.Group value={userAns} onChange={(e) => setUserAns(e.target.value)} disabled={submitted}>
          <Space direction="vertical">
            {quiz.options.map((o, i) => <Radio key={i} value={String.fromCharCode(65 + i)}>{String.fromCharCode(65 + i)}. {o}</Radio>)}
          </Space>
        </Radio.Group>
      )}

      {quiz.type === 'multiple' && quiz.options && (
        <Checkbox.Group value={userAns.split('').filter(Boolean)} onChange={(vals) => setUserAns((vals as string[]).sort().join(''))} disabled={submitted}>
          <Space direction="vertical">
            {quiz.options.map((o, i) => <Checkbox key={i} value={String.fromCharCode(65 + i)}>{String.fromCharCode(65 + i)}. {o}</Checkbox>)}
          </Space>
        </Checkbox.Group>
      )}

      {quiz.type === 'fill' && <Input value={userAns} onChange={(e) => setUserAns(e.target.value)} disabled={submitted} placeholder="填入答案" />}

      {quiz.type === 'short' && <Input.TextArea value={userAns} onChange={(e) => setUserAns(e.target.value)} disabled={submitted} rows={3} placeholder="输入简答" />}

      {!submitted && (
        <Button type="primary" size="small" style={{ marginTop: 10 }} onClick={submit} disabled={!userAns}>
          提交
        </Button>
      )}

      {submitted && lastResult && (
        <Collapse
          size="small"
          style={{ marginTop: 10 }}
          items={[
            {
              key: '1',
              label: '答案与解析',
              children: (
                <>
                  <div style={{ marginBottom: 6 }}><strong>正确答案：</strong>{quiz.answer}</div>
                  <div><strong>解析：</strong>{quiz.explanation}</div>
                  <Divider style={{ margin: '8px 0' }} />
                  <div><strong>评语：</strong>{lastResult.feedback}</div>
                </>
              )
            }
          ]}
          defaultActiveKey={['1']}
        />
      )}
    </div>
  )
}
