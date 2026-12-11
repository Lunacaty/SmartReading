import { useState, useMemo } from 'react'
import { Button, Card, Form, Input, InputNumber, Select, Switch, Space, Table, Tag, Popconfirm, App as AntdApp, Divider } from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, CheckOutlined, ThunderboltOutlined, ArrowLeftOutlined } from '@ant-design/icons'
import { useSettingsStore } from '../store/useSettingsStore'
import { DEFAULT_BASE_URLS } from '@shared/constants'
import type { AIConfig, AIConfigInput, AIProvider } from '@shared/types'

interface Props {
  onBack: () => void
}

const PROVIDERS: { value: AIProvider; label: string }[] = [
  { value: 'openai', label: 'OpenAI 兼容' },
  { value: 'ollama', label: 'Ollama（本地）' },
  { value: 'lmstudio', label: 'LM Studio（本地）' },
  { value: 'custom', label: '自定义' }
]

export default function Settings({ onBack }: Props) {
  const { configs, embeddingModel, concurrency, optimConfigId, noteConfigId, embeddingConfigId, saveConfig, deleteConfig, setDefault, testConfig, setEmbeddingModel, setConcurrency, setOptimConfig, setNoteConfig, setEmbeddingConfig } = useSettingsStore()
  const { message } = AntdApp.useApp()
  const [form] = Form.useForm<AIConfigInput>()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const [testing, setTesting] = useState<number | null>(null)

  const modelOptions = useMemo(() => {
    const opts = [{ value: null as number | null, label: '（使用默认）' }]
    for (const c of configs) opts.push({ value: c.id, label: `${c.name} (${c.model})` })
    return opts
  }, [configs])

  const SelectRow = ({ label, value, onChange }: { label: string; value: number | null; onChange: (id: number | null) => void }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ minWidth: 110, fontSize: 13 }}>{label}：</span>
      <Select style={{ width: 260 }} size="small" value={value ?? undefined} options={modelOptions} onChange={(v) => onChange(v ?? null)} allowClear placeholder="（使用默认）" />
    </div>
  )

  const openAdd = () => {
    setEditingId(null)
    form.resetFields()
    form.setFieldsValue({
      name: '',
      provider: 'openai',
      base_url: DEFAULT_BASE_URLS.openai,
      model: 'gpt-4o-mini',
      api_key: '',
      temperature: 0.3,
      max_tokens: 32768,
      supports_vision: false,
      is_default: configs.length === 0
    })
    setOpen(true)
  }

  const openEdit = (c: AIConfig) => {
    setEditingId(c.id)
    form.setFieldsValue({
      name: c.name,
      provider: c.provider as AIProvider,
      base_url: c.base_url,
      model: c.model,
      api_key: '',
      temperature: c.temperature,
      max_tokens: c.max_tokens,
      supports_vision: !!c.supports_vision,
      is_default: !!c.is_default
    })
    setOpen(true)
  }

  const submit = async () => {
    const values = await form.validateFields()
    try {
      await saveConfig(values, editingId ?? undefined)
      message.success(editingId ? '已更新' : '已添加')
      setOpen(false)
    } catch (e) {
      message.error(`保存失败：${(e as Error).message}`)
    }
  }

  const test = async (id: number) => {
    setTesting(id)
    try {
      const res = await testConfig(id)
      if (res.ok) message.success(res.message)
      else message.error(res.message)
    } finally {
      setTesting(null)
    }
  }

  const columns = [
    { title: '名称', dataIndex: 'name', key: 'name' },
    { title: '模型', dataIndex: 'model', key: 'model' },
    { title: '接口', dataIndex: 'base_url', key: 'base_url', ellipsis: true },
    {
      title: '视觉', key: 'vision',
      render: (_: unknown, r: AIConfig) => (r.supports_vision ? <Tag color="green">支持</Tag> : <Tag>否</Tag>)
    },
    {
      title: '默认', key: 'default',
      render: (_: unknown, r: AIConfig) =>
        r.is_default ? <Tag color="blue">默认</Tag> : <Button size="small" type="link" onClick={() => setDefault(r.id)}>设为默认</Button>
    },
    {
      title: '操作', key: 'op',
      render: (_: unknown, r: AIConfig) => (
        <Space size={4}>
          <Button size="small" icon={<ThunderboltOutlined />} loading={testing === r.id} onClick={() => test(r.id)}>测试</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Popconfirm title="确认删除？" onConfirm={() => deleteConfig(r.id)} okText="删除" okType="danger">
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      )
    }
  ]

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: 24 }}>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={onBack}>返回</Button>
        <h2 style={{ margin: 0 }}>设置</h2>
      </Space>

      <Card title="AI 模型配置" style={{ marginBottom: 16 }} extra={<Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>添加模型</Button>}>
        <Table
          rowKey="id"
          dataSource={configs}
          columns={columns as any}
          pagination={false}
          locale={{ emptyText: '尚未配置任何模型，点击「添加模型」开始' }}
          size="middle"
        />
      </Card>

      <Card title="模型分配" size="small" style={{ marginBottom: 16 }}>
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <SelectRow label="结构优化模型" value={optimConfigId} onChange={setOptimConfig} />
          <SelectRow label="笔记生成模型" value={noteConfigId} onChange={setNoteConfig} />
          <SelectRow label="嵌入 / RAG 模型" value={embeddingConfigId} onChange={setEmbeddingConfig} />
          <div>
            <label style={{ marginRight: 8 }}>嵌入模型名称：</label>
            <Input style={{ width: 320 }} value={embeddingModel} onChange={(e) => setEmbeddingModel(e.target.value)} placeholder="如 text-embedding-3-small" />
          </div>
          <span style={{ color: '#999', fontSize: 12 }}>留空则使用左侧"默认"模型。嵌入模型名称需与所选配置的嵌入接口兼容。</span>
        </Space>
      </Card>

      <Card title="生成设置" size="small" style={{ marginBottom: 16 }}>
        <Space direction="vertical" style={{ width: '100%' }}>
          <div>
            <label style={{ marginRight: 8 }}>API 并发数（同时生成章节数，最低 1）：</label>
            <InputNumber
              style={{ width: 120 }}
              value={concurrency}
              onChange={(v) => v != null && setConcurrency(v)}
              min={1}
              step={1}
            />
          </div>
          <span style={{ color: '#999', fontSize: 12 }}>
            设置「全部生成」时同时调用 AI 的章节数量，值越大越快，但可能触发 API 限流。
          </span>
        </Space>
      </Card>

      {open && (
        <Card
          title={editingId ? '编辑模型' : '添加模型'}
          style={{ marginTop: 16 }}
          extra={
            <Space>
              <Button onClick={() => setOpen(false)}>取消</Button>
              <Button type="primary" icon={<CheckOutlined />} onClick={submit}>保存</Button>
            </Space>
          }
        >
          <Form form={form} layout="vertical" style={{ maxWidth: 560 }}>
            <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
              <Input placeholder="如 GPT-4o / 本地 Llama" />
            </Form.Item>
            <Space style={{ width: '100%' }} styles={{ item: { flex: 1 } }}>
              <Form.Item name="provider" label="服务商" rules={[{ required: true }]} style={{ flex: 1 }}>
                <Select
                  options={PROVIDERS}
                  onChange={(v: AIProvider) => form.setFieldValue('base_url', DEFAULT_BASE_URLS[v] ?? '')}
                />
              </Form.Item>
              <Form.Item name="base_url" label="接口地址" rules={[{ required: true, message: '请输入接口地址' }]} style={{ flex: 2 }}>
                <Input placeholder="https://api.openai.com/v1" />
              </Form.Item>
            </Space>
            <Form.Item name="model" label="模型名" rules={[{ required: true, message: '请输入模型名' }]}>
              <Input placeholder="gpt-4o-mini / llama3.1 / qwen2.5" />
            </Form.Item>
            <Form.Item name="api_key" label={editingId ? 'API Key（留空则不修改）' : 'API Key'}>
              <Input.Password placeholder="sk-... 本地模型可留空" />
            </Form.Item>
            <Space style={{ width: '100%' }} styles={{ item: { flex: 1 } }}>
              <Form.Item name="temperature" label="温度" style={{ flex: 1 }}>
                <InputNumber min={0} max={2} step={0.1} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="max_tokens" label="最大输出 tokens" style={{ flex: 1 }} extra="建议 ≥ 16384，过小会导致笔记/优化内容截断">
                <InputNumber min={64} step={256} style={{ width: '100%' }} />
              </Form.Item>
            </Space>
            <Space>
              <Form.Item name="supports_vision" label="支持视觉（多模态）" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item name="is_default" label="设为默认" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Space>
          </Form>
        </Card>
      )}
    </div>
  )
}

