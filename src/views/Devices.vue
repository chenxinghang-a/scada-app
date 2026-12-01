<template>
  <div class="devices-page">
    <!-- 模拟版设备隔离提示 -->
    <el-alert
      v-if="appStore.isSimulatorEdition"
      type="warning"
      show-icon
      :closable="false"
      title="模拟版运行中：仅使用内置仿真设备，不允许添加或连接真实硬件设备。如需接入现场设备请使用真实版（SmartSCADA-Real）。"
      class="edition-alert"
    />

    <!-- 操作栏 -->
    <section class="panel">
      <div class="panel__body toolbar">
        <div class="toolbar__actions">
          <el-tooltip
            :disabled="!appStore.isSimulatorEdition"
            content="模拟版仅使用内置仿真设备，禁止添加真实硬件设备"
            placement="bottom"
          >
            <span class="toolbar__btn-wrap">
              <el-button type="primary" :disabled="appStore.isSimulatorEdition" @click="showAddDialog">
                <el-icon><Plus /></el-icon>自定义添加
              </el-button>
            </span>
          </el-tooltip>
          <el-tooltip
            :disabled="!appStore.isSimulatorEdition"
            content="模拟版仅使用内置仿真设备，禁止通过预设接入真实 PLC"
            placement="bottom"
          >
            <span class="toolbar__btn-wrap">
              <el-button :disabled="appStore.isSimulatorEdition" @click="togglePresets">
                <el-icon><Grid /></el-icon>预设设备
              </el-button>
            </span>
          </el-tooltip>
          <el-button :loading="loading" @click="refreshDevices"><el-icon><Refresh /></el-icon>刷新</el-button>
        </div>
        <div class="toolbar__meta">
          <span v-if="appStore.isSimulatorEdition" class="tag tag--warning">仅内置仿真设备</span>
          <span class="tag tag--offline">共 {{ devices.length }} 台</span>
          <span class="tag tag--success">在线 {{ onlineCount }}</span>
          <span v-if="offlineCount > 0" class="tag tag--warning">离线 {{ offlineCount }}</span>
        </div>
      </div>
    </section>

    <!-- 预设设备面板 -->
    <el-collapse-transition>
      <section v-show="showPresets && !appStore.isSimulatorEdition" class="panel">
        <div class="panel__header">
          <span>预设设备</span>
          <el-button type="success" size="small" :disabled="presetBusy" @click="addAllPresets">一键添加全部</el-button>
        </div>
        <div class="panel__body">
          <el-tabs v-model="presetCategory" type="card">
            <el-tab-pane v-for="cat in presetCategories" :key="cat" :label="cat" :name="cat" />
          </el-tabs>
          <div v-if="filteredPresets.length" class="preset-grid">
            <button v-for="p in filteredPresets" :key="p.id" type="button" class="preset-card" @click="addPreset(p)">
              <div class="preset-card__name">{{ p.name }}</div>
              <div class="preset-card__tag"><span class="tag tag--info">{{ protocolLabel(p.protocol) }}</span></div>
              <div class="preset-card__desc">{{ p.description }}</div>
            </button>
          </div>
          <el-empty v-else description="该分类下暂无预设设备" :image-size="70" />
        </div>
      </section>
    </el-collapse-transition>

    <!-- 设备列表 -->
    <section class="panel">
      <div class="panel__header">
        <span>设备列表</span>
        <span class="panel__meta">共 {{ devices.length }} 台设备</span>
      </div>
      <div class="panel__body panel__body--flush">
        <el-table :data="devices" stripe v-loading="loading" class="device-table">
          <el-table-column prop="device_id" label="设备ID" width="180" show-overflow-tooltip>
            <template v-slot:default="{ row }"><span class="mono">{{ row.device_id }}</span></template>
          </el-table-column>
          <el-table-column label="设备名称" min-width="200" show-overflow-tooltip>
            <template v-slot:default="{ row }">{{ row.name || row.device_name || row.device_id }}</template>
          </el-table-column>
          <el-table-column label="协议" width="120">
            <template v-slot:default="{ row }">
              <span class="tag tag--info">{{ protocolLabel(row.protocol) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="地址" width="200" show-overflow-tooltip>
            <template v-slot:default="{ row }">
              <span class="mono">{{ formatAddress(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template v-slot:default="{ row }">
              <span class="tag" :class="row.connected ? 'tag--success' : 'tag--offline'">
                <span class="status-dot" :class="row.connected ? 'status-dot--success' : 'status-dot--offline'"></span>
                {{ row.connected ? '在线' : '离线' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="数据点" width="90" align="right">
            <template v-slot:default="{ row }"><span class="mono">{{ countDataPoints(row) }}</span></template>
          </el-table-column>
          <el-table-column label="操作" width="240" fixed="right" align="right">
            <template v-slot:default="{ row }">
              <div class="row-actions">
                <el-button type="primary" link size="small" @click="testDevice(row)">测试</el-button>
                <el-button type="warning" link size="small" @click="editDevice(row)">编辑</el-button>
                <el-button type="info" link size="small" @click="viewData(row)">数据</el-button>
                <span class="row-actions__sep" aria-hidden="true"></span>
                <el-popconfirm
                  title="删除后不可恢复，确定删除此设备？"
                  confirm-button-text="删除"
                  cancel-button-text="取消"
                  confirm-button-type="danger"
                  width="240"
                  @confirm="deleteDevice(row)"
                >
                  <template v-slot:reference>
                    <el-button link size="small" class="btn-danger-link">删除</el-button>
                  </template>
                </el-popconfirm>
              </div>
            </template>
          </el-table-column>
          <template v-slot:empty>
            <el-empty :description="appStore.isSimulatorEdition ? '暂无内置仿真设备' : '还没有设备，可自定义添加或从预设中添加'" :image-size="90">
              <template v-if="!appStore.isSimulatorEdition">
                <el-button type="primary" @click="showAddDialog">自定义添加</el-button>
                <el-button @click="showPresets = true">从预设添加</el-button>
              </template>
            </el-empty>
          </template>
        </el-table>
      </div>
    </section>

    <!-- 添加/编辑对话框 -->
    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑设备' : '添加设备'" width="min(720px, 92vw)" top="5vh" class="device-dialog">
      <el-alert
        v-if="lockHardwareEdit"
        type="warning"
        show-icon
        :closable="false"
        title="模拟版中设备的通信协议、主机地址、端口与串口参数已锁定，不允许改为真实硬件连接。"
        style="margin-bottom: 14px"
      />
      <el-form :model="form" :rules="deviceRules" ref="deviceFormRef" label-width="110px" class="device-form">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="设备ID">
              <el-input v-model="form.device_id" :disabled="isEdit" placeholder="如 schneider_m340_01" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="设备名称">
              <el-input v-model="form.name" placeholder="如 施耐德M340 PLC" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="16">
          <el-col :span="8">
            <el-form-item label="协议">
              <el-select v-model="form.protocol" :disabled="lockHardwareEdit" @change="onProtocolChange" style="width:100%">
                <el-option label="Modbus TCP" value="modbus_tcp" />
                <el-option label="Modbus RTU" value="modbus_rtu" />
                <el-option label="三菱MC协议" value="mc" />
                <el-option label="欧姆龙FINS" value="fins" />
                <el-option label="OPC UA" value="opcua" />
                <el-option label="MQTT" value="mqtt" />
                <el-option label="REST HTTP" value="rest" />
                <el-option label="自定义适配器" value="custom" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="设备分类">
              <el-select v-model="form.device_category" style="width:100%">
                <el-option label="仪表/传感器 (instrument)" value="instrument" />
                <el-option label="机械/执行 (mechanical)" value="mechanical" />
                <el-option label="安全联锁 (safety)" value="safety" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="采集间隔(s)">
              <el-input-number v-model="form.collection_interval" :min="1" :max="3600" style="width:100%" />
            </el-form-item>
          </el-col>
        </el-row>

        <!-- Modbus TCP/RTU 字段 -->
        <template v-if="form.protocol?.startsWith('modbus')">
          <div class="form-section-title">Modbus 配置</div>
          <el-row :gutter="16">
            <el-col :span="form.protocol === 'modbus_rtu' ? 6 : 8">
              <el-form-item :label="form.protocol === 'modbus_rtu' ? '串口' : 'IP地址'" prop="host">
                <el-input v-model="form.host" :disabled="lockHardwareEdit" :placeholder="form.protocol === 'modbus_rtu' ? 'COM1' : '192.168.1.100'" />
              </el-form-item>
            </el-col>
            <el-col :span="form.protocol === 'modbus_rtu' ? 6 : 8">
              <el-form-item label="端口" prop="port">
                <el-input-number v-model="form.port" :disabled="lockHardwareEdit" :min="1" :max="65535" style="width:100%" />
              </el-form-item>
            </el-col>
            <el-col v-if="form.protocol === 'modbus_rtu'" :span="6">
              <el-form-item label="波特率">
                <el-select v-model="form.baudrate" :disabled="lockHardwareEdit" style="width:100%">
                  <el-option :value="9600" label="9600" />
                  <el-option :value="19200" label="19200" />
                  <el-option :value="38400" label="38400" />
                  <el-option :value="115200" label="115200" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="form.protocol === 'modbus_rtu' ? 6 : 8">
              <el-form-item label="从站ID">
                <el-input-number v-model="form.slave_id" :disabled="lockHardwareEdit" :min="1" :max="247" style="width:100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <div class="form-section-title">寄存器配置</div>
          <div v-for="(reg, i) in form.registers" :key="i" class="register-row">
            <el-input v-model="reg.name" placeholder="名称" style="width:120px" />
            <el-input v-model="reg.description" placeholder="描述" style="width:140px" />
            <el-input-number v-model="reg.address" placeholder="地址" :min="0" :max="65535" style="width:95px" />
            <el-select v-model="reg.data_type" style="width:100px">
              <el-option label="INT16" value="int16" />
              <el-option label="UINT16" value="uint16" />
              <el-option label="INT32" value="int32" />
              <el-option label="UINT32" value="uint32" />
              <el-option label="FLOAT32" value="float32" />
              <el-option label="FLOAT64" value="float64" />
              <el-option label="BOOL" value="bool" />
            </el-select>
            <el-input v-model="reg.unit" placeholder="单位" style="width:60px" />
            <el-button type="danger" :icon="Delete" circle size="small" @click="form.registers.splice(i, 1)" />
          </div>
          <el-button type="primary" link @click="addRegister"><el-icon><Plus /></el-icon> 添加寄存器</el-button>
        </template>

        <!-- OPC UA 字段 -->
        <template v-if="form.protocol === 'opcua'">
          <div class="form-section-title">OPC UA 配置</div>
          <el-row :gutter="16">
            <el-col :span="14">
              <el-form-item label="端点URL" prop="endpoint">
                <el-input v-model="form.endpoint" :disabled="lockHardwareEdit" placeholder="opc.tcp://192.168.1.100:4840" />
              </el-form-item>
            </el-col>
            <el-col :span="10">
              <el-form-item label="安全模式">
                <el-select v-model="form.security_mode" :disabled="lockHardwareEdit" style="width:100%">
                  <el-option label="None" value="None" />
                  <el-option label="Sign" value="Sign" />
                  <el-option label="SignAndEncrypt" value="SignAndEncrypt" />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="用户名"><el-input v-model="form.username" :disabled="lockHardwareEdit" placeholder="可选" /></el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="密码"><el-input v-model="form.password" :disabled="lockHardwareEdit" type="password" show-password placeholder="可选" /></el-form-item>
            </el-col>
          </el-row>
          <div class="form-section-title">节点配置 (nodes)</div>
          <div v-for="(node, i) in form.nodes" :key="i" class="register-row">
            <el-input v-model="node.name" placeholder="点位名" style="width:130px" />
            <el-input v-model="node.node_id" placeholder="ns=2;s=Tag1" style="width:220px" />
            <el-input v-model="node.unit" placeholder="单位" style="width:70px" />
            <el-button type="danger" :icon="Delete" circle size="small" @click="form.nodes.splice(i, 1)" />
          </div>
          <el-button type="primary" link @click="addNode"><el-icon><Plus /></el-icon> 添加节点</el-button>
        </template>

        <!-- MC/FINS 字段 -->
        <template v-if="form.protocol === 'mc' || form.protocol === 'fins'">
          <div class="form-section-title">{{ form.protocol === 'mc' ? '三菱MC协议' : '欧姆龙FINS' }} 配置</div>
          <el-row :gutter="16">
            <el-col :span="form.protocol === 'mc' ? 8 : 12">
              <el-form-item label="IP地址" prop="host">
                <el-input v-model="form.host" :disabled="lockHardwareEdit" :placeholder="form.protocol === 'mc' ? '192.168.1.100' : '192.168.1.200'" />
              </el-form-item>
            </el-col>
            <el-col :span="form.protocol === 'mc' ? 6 : 12">
              <el-form-item label="端口" prop="port">
                <el-input-number v-model="form.port" :disabled="lockHardwareEdit" :min="1" :max="65535" style="width:100%" />
              </el-form-item>
            </el-col>
            <el-col v-if="form.protocol === 'mc'" :span="5">
              <el-form-item label="网络号"><el-input-number v-model="form.network" :disabled="lockHardwareEdit" :min="0" :max="255" style="width:100%" /></el-form-item>
            </el-col>
            <el-col v-if="form.protocol === 'mc'" :span="5">
              <el-form-item label="PC号"><el-input-number v-model="form.pc" :disabled="lockHardwareEdit" :min="0" :max="255" style="width:100%" /></el-form-item>
            </el-col>
          </el-row>
          <div class="form-section-title">寄存器配置</div>
          <div v-for="(reg, i) in form.registers" :key="i" class="register-row">
            <el-input v-model="reg.name" placeholder="名称" style="width:120px" />
            <el-input v-model="reg.description" placeholder="描述" style="width:140px" />
            <el-input-number v-model="reg.address" placeholder="地址" :min="0" :max="65535" style="width:95px" />
            <el-select v-model="reg.data_type" style="width:100px">
              <el-option label="INT16" value="int16" />
              <el-option label="UINT16" value="uint16" />
              <el-option label="INT32" value="int32" />
              <el-option label="UINT32" value="uint32" />
              <el-option label="FLOAT32" value="float32" />
              <el-option label="FLOAT64" value="float64" />
              <el-option label="BOOL" value="bool" />
            </el-select>
            <el-input v-model="reg.unit" placeholder="单位" style="width:60px" />
            <el-button type="danger" :icon="Delete" circle size="small" @click="form.registers.splice(i, 1)" />
          </div>
          <el-button type="primary" link @click="addRegister"><el-icon><Plus /></el-icon> 添加寄存器</el-button>
        </template>

        <!-- MQTT 字段 -->
        <template v-if="form.protocol === 'mqtt'">
          <div class="form-section-title">MQTT 配置</div>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="Broker地址" prop="host">
                <el-input v-model="form.host" :disabled="lockHardwareEdit" placeholder="192.168.1.100" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="端口" prop="port">
                <el-input-number v-model="form.port" :disabled="lockHardwareEdit" :min="1" :max="65535" style="width:100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="用户名"><el-input v-model="form.username" :disabled="lockHardwareEdit" placeholder="可选" /></el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="密码"><el-input v-model="form.password" :disabled="lockHardwareEdit" type="password" show-password placeholder="可选" /></el-form-item>
            </el-col>
          </el-row>
          <div class="form-section-title">订阅主题 (topics)</div>
          <div v-for="(topic, i) in form.topics" :key="i" class="register-row">
            <el-input v-model="topic.name" placeholder="点位名" style="width:110px" />
            <el-input v-model="topic.topic" placeholder="sensors/temp" style="width:170px" />
            <el-input v-model="topic.json_path" placeholder="JSON路径 (可选)" style="width:120px" />
            <el-input v-model="topic.unit" placeholder="单位" style="width:65px" />
            <el-button type="danger" :icon="Delete" circle size="small" @click="form.topics.splice(i, 1)" />
          </div>
          <el-button type="primary" link @click="addTopic"><el-icon><Plus /></el-icon> 添加主题</el-button>
        </template>

        <!-- REST 字段 -->
        <template v-if="form.protocol === 'rest'">
          <div class="form-section-title">REST 配置</div>
          <el-row :gutter="16">
            <el-col :span="14">
              <el-form-item label="基础URL" prop="base_url">
                <el-input v-model="form.base_url" :disabled="lockHardwareEdit" placeholder="http://192.168.1.100:8080" />
              </el-form-item>
            </el-col>
            <el-col :span="10">
              <el-form-item label="轮询间隔(s)">
                <el-input-number v-model="form.poll_interval" :min="1" :max="3600" style="width:100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-row :gutter="16">
            <el-col :span="10">
              <el-form-item label="认证方式">
                <el-select v-model="form.auth_type" :disabled="lockHardwareEdit" style="width:100%">
                  <el-option label="无认证" value="none" />
                  <el-option label="Bearer Token" value="bearer" />
                  <el-option label="API Key" value="api_key" />
                  <el-option label="Basic Auth" value="basic" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col v-if="form.auth_type === 'bearer' || form.auth_type === 'api_key'" :span="14">
              <el-form-item label="密钥/Token"><el-input v-model="form.auth_token" :disabled="lockHardwareEdit" type="password" show-password /></el-form-item>
            </el-col>
            <el-col v-if="form.auth_type === 'basic'" :span="7">
              <el-form-item label="用户名"><el-input v-model="form.auth_username" :disabled="lockHardwareEdit" /></el-form-item>
            </el-col>
            <el-col v-if="form.auth_type === 'basic'" :span="7">
              <el-form-item label="密码"><el-input v-model="form.auth_password" :disabled="lockHardwareEdit" type="password" show-password /></el-form-item>
            </el-col>
          </el-row>
          <div class="form-section-title">接口端点 (endpoints)</div>
          <div v-for="(ep, i) in form.endpoints" :key="i" class="register-row">
            <el-input v-model="ep.name" placeholder="点位名" style="width:110px" />
            <el-input v-model="ep.path" placeholder="/api/metrics" style="width:160px" />
            <el-input v-model="ep.json_path" placeholder="JSON路径" style="width:110px" />
            <el-input v-model="ep.unit" placeholder="单位" style="width:65px" />
            <el-button type="danger" :icon="Delete" circle size="small" @click="form.endpoints.splice(i, 1)" />
          </div>
          <el-button type="primary" link @click="addEndpoint"><el-icon><Plus /></el-icon> 添加端点</el-button>
        </template>

        <!-- 自定义适配器字段 -->
        <template v-if="form.protocol === 'custom'">
          <div class="form-section-title">自定义适配器 (AdapterSpec)</div>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="传输模式">
                <el-select v-model="form.adapter.transport" :disabled="lockHardwareEdit" style="width:100%">
                  <el-option label="HTTP / JSON (http)" value="http" />
                  <el-option label="工厂插件 (plugin)" value="plugin" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="轮询间隔(s)">
                <el-input-number v-model="form.poll_interval" :min="1" :max="3600" style="width:100%" />
              </el-form-item>
            </el-col>
          </el-row>
          <template v-if="form.adapter.transport === 'plugin'">
            <el-form-item label="插件名">
              <el-input v-model="form.adapter.plugin" :disabled="lockHardwareEdit" placeholder="扩展目录中的插件名（不含.py）" />
            </el-form-item>
            <el-form-item label="插件参数(JSON)">
              <el-input v-model="customJsonDraft.settings" type="textarea" :rows="3" placeholder="{}" />
            </el-form-item>
          </template>
          <template v-else>
            <el-row :gutter="16">
              <el-col :span="14">
                <el-form-item label="基础URL">
                  <el-input v-model="form.adapter.base_url" :disabled="lockHardwareEdit" placeholder="https://mes.example.com/api/v1" />
                </el-form-item>
              </el-col>
              <el-col :span="10">
                <el-form-item label="请求路径">
                  <el-input v-model="form.adapter.request.path" :disabled="lockHardwareEdit" placeholder="/points" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="点位映射(JSON)">
              <el-input v-model="customJsonDraft.points" type="textarea" :rows="4" placeholder='[{"name": "temperature", "path": "value", "type": "float"}]' />
            </el-form-item>
          </template>
        </template>

        <el-form-item label="启用">
          <el-switch v-model="form.enabled" />
        </el-form-item>
      </el-form>
      <template v-slot:footer>
        <el-button :disabled="saving" @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveDevice">保存</el-button>
      </template>
    </el-dialog>

    <!-- 测试结果弹窗 -->
    <el-dialog v-model="testDialogVisible" title="连接测试" width="420px">
      <el-result
        :icon="testResult.success ? 'success' : 'error'"
        :title="testResult.success ? '连接成功' : '连接失败'"
        :sub-title="testResult.message"
      />
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, reactive, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { Delete } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { devicesApi, type Device } from '@/api'
import { useAppStore } from '@/stores/app'
import { showActionError } from '@/utils/error'

const router = useRouter()
const appStore = useAppStore()
const lockHardwareEdit = computed(() => appStore.isSimulatorEdition)

const devices = ref<Device[]>([])
const loading = ref(false)
const dialogVisible = ref(false)
const testDialogVisible = ref(false)
const isEdit = ref(false)
const showPresets = ref(false)
const presetCategory = ref('Modbus')

const form = reactive<any>({
  device_id: '', name: '', protocol: 'modbus_tcp', device_category: 'instrument',
  host: '127.0.0.1', port: 502, slave_id: 1, baudrate: 9600,
  endpoint: 'opc.tcp://localhost:4840', security_mode: 'None', username: '', password: '',
  nodes: [] as any[],
  topics: [] as any[],
  base_url: 'http://localhost:8080', poll_interval: 5, auth_type: 'none',
  auth_token: '', auth_username: '', auth_password: '',
  endpoints: [] as any[],
  network: 0, pc: 255,
  adapter: { transport: 'http', base_url: '', request: { method: 'GET', path: '/points' }, points: [], plugin: '', settings: {} },
  collection_interval: 5, enabled: true, registers: [] as any[],
})
const customJsonDraft = reactive({ points: '[]', settings: '{}' })

const testResult = reactive({ success: false, message: '' })
const deviceFormRef = ref<any>(null)
const saving = ref(false)        // 保存中标记，防止连点重复创建设备
const presetBusy = ref(false)    // 预设添加中标记，防止并发重复添加
const HOST_PORT_PROTOCOLS = new Set(['modbus_tcp', 'modbus_rtu', 'mc', 'fins', 'mqtt'])
const deviceRules = {
  device_id: [{ required: true, message: '请输入设备ID', trigger: 'blur' }],
  name: [{ required: true, message: '请输入设备名称', trigger: 'blur' }],
  protocol: [{ required: true, message: '请选择协议', trigger: 'change' }],
  host: [{
    validator: (_r: any, v: any, cb: (e?: Error) => void) => {
      if (HOST_PORT_PROTOCOLS.has(form.protocol) && !String(v || '').trim()) cb(new Error('请输入地址'))
      else cb()
    },
    trigger: 'blur',
  }],
  port: [{
    validator: (_r: any, v: any, cb: (e?: Error) => void) => {
      if (!HOST_PORT_PROTOCOLS.has(form.protocol)) { cb(); return }
      const n = Number(v)
      if (!Number.isInteger(n) || n < 1 || n > 65535) cb(new Error('端口范围 1-65535'))
      else cb()
    },
    trigger: 'blur',
  }],
  endpoint: [{
    validator: (_r: any, v: any, cb: (e?: Error) => void) => {
      if (form.protocol === 'opcua' && !String(v || '').trim()) cb(new Error('请输入 OPC UA 端点URL'))
      else cb()
    },
    trigger: 'blur',
  }],
  base_url: [{
    validator: (_r: any, v: any, cb: (e?: Error) => void) => {
      if (form.protocol === 'rest' && !String(v || '').trim()) cb(new Error('请输入 REST 基础URL'))
      else cb()
    },
    trigger: 'blur',
  }],
}

// 预设设备（从后端API加载）
const presetCategories = ref<string[]>([])
const presets = ref<any[]>([])

async function loadPresets() {
  try {
    const data = await devicesApi.getPresets()
    presets.value = data.presets || []
    // 从预设数据中提取分类
    const cats = new Set(presets.value.map(p => p.category).filter(Boolean))
    presetCategories.value = cats.size > 0 ? Array.from(cats).sort() : ['Modbus', 'MC协议', 'FINS', 'OPC UA', 'MQTT', 'REST']
  } catch (e: any) {
    console.warn('[Devices] 加载预设失败，使用本地默认:', e?.message || e)
    // 降级：使用本地默认预设
    presetCategories.value = ['Modbus', 'MC协议', 'FINS', 'OPC UA', 'MQTT', 'REST']
    presets.value = [
      { id: 'schneider_m340_01', name: '施耐德M340 PLC', protocol: 'modbus_tcp', category: 'Modbus', description: '施耐德M340 PLC - 水处理控制' },
      { id: 'abb_m4m_01', name: 'ABB M4M仪表', protocol: 'modbus_tcp', category: 'Modbus', description: 'ABB M4M电力监测仪表' },
      { id: 'siemens_1500_01', name: '西门子S7-1500', protocol: 'modbus_tcp', category: 'Modbus', description: '西门子S7-1500 PLC - 锅炉控制' },
      { id: 'fx5u_mc', name: '三菱FX5U (MC协议)', protocol: 'mc', category: 'MC协议', description: '三菱FX5U SLMP/3E帧协议' },
      { id: 'nj501_fins', name: '欧姆龙NJ501 (FINS)', protocol: 'fins', category: 'FINS', description: '欧姆龙NJ系列FINS/TCP协议' },
      { id: 'opcua_plc_01', name: 'OPC UA PLC', protocol: 'opcua', category: 'OPC UA', description: 'OPC UA PLC测试设备' },
      { id: 'vibration_sensor_01', name: 'MQTT振动传感器', protocol: 'mqtt', category: 'MQTT', description: 'MQTT振动监测节点' },
    ]
  }
}

const filteredPresets = computed(() => presets.value.filter(p => p.category === presetCategory.value))
const onlineCount = computed(() => devices.value.filter(d => (d as any).connected).length)
const offlineCount = computed(() => devices.value.length - onlineCount.value)

onMounted(() => {
  refreshDevices()
  if (!appStore.isSimulatorEdition) loadPresets()
})

function togglePresets() {
  if (appStore.isSimulatorEdition) {
    ElMessage.warning('模拟版仅使用内置仿真设备，不支持添加真实预设设备')
    return
  }
  showPresets.value = !showPresets.value
  if (showPresets.value && presets.value.length === 0) {
    loadPresets()
  }
}

async function refreshDevices() {
  loading.value = true
  try {
    const data = await devicesApi.getAll()
    devices.value = data.devices || []
  } catch (e: any) { console.warn('[Devices] 加载失败:', e?.message || e) }
  finally { loading.value = false }
}

function showAddDialog() {
  if (appStore.isSimulatorEdition) {
    ElMessage.warning('模拟版仅使用内置仿真设备，不允许添加真实硬件设备')
    return
  }
  isEdit.value = false
  Object.assign(form, {
    device_id: '', name: '', protocol: 'modbus_tcp', device_category: 'instrument',
    host: '127.0.0.1', port: 502, slave_id: 1, baudrate: 9600,
    endpoint: 'opc.tcp://localhost:4840', security_mode: 'None', username: '', password: '',
    nodes: [], topics: [],
    base_url: 'http://localhost:8080', poll_interval: 5, auth_type: 'none',
    auth_token: '', auth_username: '', auth_password: '', endpoints: [],
    network: 0, pc: 255,
    adapter: { transport: 'http', base_url: '', request: { method: 'GET', path: '/points' }, points: [], plugin: '', settings: {} },
    collection_interval: 5, enabled: true, registers: [],
  })
  customJsonDraft.points = '[]'
  customJsonDraft.settings = '{}'
  dialogVisible.value = true
}

function hydrateFormFromDevice(device: any) {
  const adapter = device?.adapter && typeof device.adapter === 'object' ? device.adapter : {}
  Object.assign(form, {
    device_id: device.device_id || device.id || '',
    name: device.name || device.device_name || '',
    protocol: device.protocol || 'modbus_tcp',
    device_category: device.device_category || 'instrument',
    host: device.host ?? '127.0.0.1',
    port: device.port ?? 502,
    slave_id: device.slave_id ?? 1,
    baudrate: device.baudrate ?? 9600,
    endpoint: device.endpoint || 'opc.tcp://localhost:4840',
    security_mode: device.security_mode || 'None',
    username: device.username || '',
    password: device.password || '',
    nodes: Array.isArray(device.nodes) ? device.nodes.map((n: any) => ({ ...n })) : [],
    topics: Array.isArray(device.topics) ? device.topics.map((t: any) => ({ ...t })) : [],
    base_url: device.base_url || 'http://localhost:8080',
    poll_interval: device.poll_interval ?? device.collection_interval ?? 5,
    auth_type: device.auth_type || 'none',
    auth_token: device.auth_token || '',
    auth_username: device.auth_username || '',
    auth_password: device.auth_password || '',
    endpoints: Array.isArray(device.endpoints) ? device.endpoints.map((ep: any) => ({ ...ep })) : [],
    network: device.network ?? 0,
    pc: device.pc ?? 255,
    adapter: {
      transport: adapter.transport || (adapter.plugin ? 'plugin' : 'http'),
      base_url: adapter.base_url || '',
      request: { method: adapter.request?.method || 'GET', path: adapter.request?.path || '/points' },
      points: Array.isArray(adapter.points) ? adapter.points.map((p: any) => ({ ...p })) : [],
      plugin: adapter.plugin || '',
      settings: adapter.settings && typeof adapter.settings === 'object' ? { ...adapter.settings } : {},
    },
    collection_interval: device.collection_interval ?? 5,
    enabled: device.enabled !== false,
    registers: Array.isArray(device.registers) ? device.registers.map((r: any) => ({ ...r })) : [],
  })
  customJsonDraft.points = JSON.stringify(form.adapter.points || [], null, 2)
  customJsonDraft.settings = JSON.stringify(form.adapter.settings || {}, null, 2)
}

async function editDevice(device: any) {
  isEdit.value = true
  hydrateFormFromDevice(device)
  dialogVisible.value = true
  try {
    const detail = await devicesApi.getById(device.device_id)
    const full = (detail as any)?.device || detail
    if (full && dialogVisible.value && form.device_id === (full.device_id || full.id)) {
      hydrateFormFromDevice(full)
    }
  } catch (e: any) {
    console.warn('[Devices] 拉取设备详情失败:', e?.message || e)
  }
}

function onProtocolChange(protocol: string) {
  const defaults: Record<string, any> = {
    modbus_tcp: { host: '127.0.0.1', port: 502 },
    modbus_rtu: { host: 'COM1', port: 502, baudrate: 9600 },
    mc: { host: '192.168.1.100', port: 5000, network: 0, pc: 255 },
    fins: { host: '192.168.1.200', port: 9600 },
    opcua: { endpoint: 'opc.tcp://localhost:4840', port: 4840 },
    mqtt: { host: 'localhost', port: 1883 },
    rest: { base_url: 'http://localhost:8080', poll_interval: 10 },
    custom: { poll_interval: 5 },
  }
  const d = defaults[protocol]
  if (d) Object.assign(form, d)
}

function addRegister() {
  form.registers.push({ name: '', description: '', address: 0, data_type: 'int16', scale: 1, unit: '', rw: 'r' })
}
function addNode() { form.nodes.push({ name: '', node_id: '', unit: '' }) }
function addTopic() { form.topics.push({ name: '', topic: '', json_path: '', unit: '' }) }
function addEndpoint() { form.endpoints.push({ name: '', path: '', method: 'GET', json_path: '', unit: '' }) }

function buildDevicePayload(isUpdate: boolean): Record<string, any> {
  const base: Record<string, any> = {
    device_id: form.device_id,
    name: form.name,
    protocol: form.protocol,
    device_category: form.device_category || 'instrument',
    collection_interval: form.collection_interval,
    enabled: form.enabled,
  }
  if (!isUpdate) base.id = form.device_id
  if (form.protocol === 'modbus_tcp' || form.protocol === 'modbus_rtu') {
    base.host = form.host
    base.port = form.port
    base.slave_id = form.slave_id
    base.registers = form.registers
    if (form.protocol === 'modbus_rtu') base.baudrate = form.baudrate
  } else if (form.protocol === 'opcua') {
    base.endpoint = form.endpoint
    base.security_mode = form.security_mode || 'None'
    if (form.username) { base.username = form.username; base.password = form.password || '' }
    base.nodes = form.nodes
  } else if (form.protocol === 'mqtt') {
    base.host = form.host
    base.port = form.port
    if (form.username) { base.username = form.username; base.password = form.password || '' }
    base.topics = form.topics
  } else if (form.protocol === 'rest') {
    base.base_url = form.base_url
    base.poll_interval = form.poll_interval
    base.auth_type = form.auth_type || 'none'
    if (base.auth_type === 'bearer' || base.auth_type === 'api_key') base.auth_token = form.auth_token || ''
    else if (base.auth_type === 'basic') {
      base.auth_username = form.auth_username || ''
      base.auth_password = form.auth_password || ''
    }
    base.endpoints = form.endpoints
  } else if (form.protocol === 'mc') {
    base.host = form.host
    base.port = form.port
    base.network = form.network ?? 0
    base.pc = form.pc ?? 255
    base.registers = form.registers
  } else if (form.protocol === 'fins') {
    base.host = form.host
    base.port = form.port
    base.registers = form.registers
  } else if (form.protocol === 'custom') {
    base.poll_interval = form.poll_interval
    if (form.adapter.transport === 'plugin') {
      let settings: Record<string, any> = {}
      try { settings = JSON.parse(customJsonDraft.settings || '{}') } catch { throw new Error('插件参数不是合法 JSON') }
      base.adapter = { transport: 'plugin', plugin: form.adapter.plugin, settings }
    } else {
      let points: any[] = []
      try { points = JSON.parse(customJsonDraft.points || '[]') } catch { throw new Error('点位映射不是合法 JSON 数组') }
      if (!Array.isArray(points)) throw new Error('点位映射必须是 JSON 数组')
      base.adapter = {
        transport: 'http',
        base_url: form.adapter.base_url,
        request: { method: form.adapter.request?.method || 'GET', path: form.adapter.request?.path || '/' },
        points,
      }
    }
  }
  return base
}

async function saveDevice() {
  if (saving.value) return
  if (!isEdit.value && appStore.isSimulatorEdition) {
    ElMessage.warning('模拟版仅使用内置仿真设备，不允许添加真实硬件设备')
    return
  }
  if (deviceFormRef.value) {
    try { await deviceFormRef.value.validate() } catch { return }
  }
  saving.value = true
  try {
    const payload = buildDevicePayload(isEdit.value)
    if (isEdit.value) {
      await devicesApi.update(form.device_id, payload)
      ElMessage.success('设备更新成功')
    } else {
      await devicesApi.create(payload)
      ElMessage.success('设备添加成功')
    }
    dialogVisible.value = false
    refreshDevices()
  } catch (e: any) { showActionError('保存设备', e) }
  finally { saving.value = false }
}

async function deleteDevice(device: Device) {
  try {
    await devicesApi.delete(device.device_id)
    ElMessage.success('设备已删除')
    refreshDevices()
  } catch (e: any) { console.error('[Devices] 操作失败:', e); ElMessage.error('删除失败: ' + (e?.response?.data?.error || e?.message || '未知错误')) }
}

async function testDevice(device: Device) {
  try {
    const data = await devicesApi.test(device.device_id)
    testResult.success = data.success
    testResult.message = data.message
    testDialogVisible.value = true
  } catch (e: any) { console.error('[Devices] 操作失败:', e); ElMessage.error('测试失败: ' + (e?.response?.data?.error || e?.message || '未知错误')) }
}

function viewData(device: Device) {
  router.push({ path: '/history', query: { device: device.device_id } })
}

async function addPreset(preset: any) {
  if (appStore.isSimulatorEdition) {
    ElMessage.warning('模拟版不允许添加真实硬件预设设备')
    return
  }
  if (presetBusy.value) return
  presetBusy.value = true
  try {
    // 后端失败时返回 200 + {success:false,message}，必须显式判断，否则会假成功
    // ⚠️ 走包装层 `devicesApi.addPreset`，**不要**在这里直接 `api.post(...)`。
    //    原先这里是绕过包装层的重复实现，导致 `devicesApi.addPreset` /
    //    `addAllPresets` 两个包装方法**从来没人调用**（round 196 的接线状态扫描抓到）。
    //    注意本文件有同名本地函数 `addPreset`，所以必须带 `devicesApi.` 前缀。
    const res: any = await devicesApi.addPreset(preset.id)
    if (res?.success === false) { ElMessage.error(res?.message || `添加预设「${preset.name}」失败`); return }
    ElMessage.success(`已添加: ${preset.name}`)
    refreshDevices()
  } catch (e: any) {
    // 之前只打 console，用户看不到任何反馈；改为明确报错
    showActionError(`添加预设「${preset.name}」`, e)
  } finally { presetBusy.value = false }
}

async function addAllPresets() {
  if (appStore.isSimulatorEdition) {
    ElMessage.warning('模拟版不允许添加真实硬件预设设备')
    return
  }
  if (presetBusy.value) return
  presetBusy.value = true
  try {
    const res: any = await devicesApi.addAllPresets()
    if (res?.success === false) { ElMessage.error(res?.message || '添加全部预设失败'); return }
    ElMessage.success('全部预设设备已添加')
    refreshDevices()
  } catch (e: any) {
    showActionError('添加全部预设', e)
  } finally { presetBusy.value = false }
}

function formatAddress(row: any): string {
  if (row?.endpoint) return String(row.endpoint)
  if (row?.base_url) return String(row.base_url)
  if (row?.adapter?.base_url) return String(row.adapter.base_url)
  if (row?.adapter?.plugin) return `plugin:${row.adapter.plugin}`
  if (row?.host) return `${row.host}${row.port ? ':' + row.port : ''}`
  return '-'
}

function countDataPoints(row: any): number {
  const fromArrays =
    (Array.isArray(row?.registers) ? row.registers.length : 0) +
    (Array.isArray(row?.nodes) ? row.nodes.length : 0) +
    (Array.isArray(row?.topics) ? row.topics.length : 0) +
    (Array.isArray(row?.endpoints) ? row.endpoints.length : 0) +
    (Array.isArray(row?.adapter?.points) ? row.adapter.points.length : 0)
  if (fromArrays > 0) return fromArrays
  return Number(row?.register_count ?? 0)
}

// 协议展示名（仅呈现层映射，不改动协议字段值）
function protocolLabel(p: string) {
  const map: Record<string, string> = {
    modbus_tcp: 'Modbus TCP', modbus_rtu: 'Modbus RTU', mc: '三菱 MC',
    fins: '欧姆龙 FINS', opcua: 'OPC UA', mqtt: 'MQTT', rest: 'REST', custom: '自定义适配器',
  }
  return map[p] || p || '未知'
}
</script>

<style scoped>
.devices-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: 0;
  color: var(--text-primary);
}

.edition-alert {
  border-radius: var(--radius-md);
}

.toolbar__btn-wrap {
  display: inline-flex;
}

.panel__meta {
  font-size: var(--font-xs);
  font-weight: var(--weight-normal);
  color: var(--text-muted);
}

.panel__body--flush { padding: 0; }

/* ===== 操作栏 ===== */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.toolbar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.toolbar__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

/* ===== 预设卡片 ===== */
.preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
}

.preset-card {
  display: block;
  width: 100%;
  text-align: left;
  padding: var(--space-3);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  cursor: pointer;
  font-family: inherit;
  transition: border-color var(--duration-fast) var(--ease-out),
    background var(--duration-fast) var(--ease-out);
}

.preset-card:hover {
  border-color: var(--color-brand);
  background: var(--bg-hover);
}

.preset-card__name {
  font-size: var(--font-base);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  margin-bottom: var(--space-2);
}

.preset-card__tag { margin-bottom: var(--space-2); }

.preset-card__desc {
  font-size: var(--font-xs);
  color: var(--text-muted);
  line-height: var(--leading-base);
}

/* ===== 表格 ===== */
.device-table { width: 100%; }

.device-table :deep(.el-table__header th.el-table__cell) {
  background: var(--bg-sunken);
  color: var(--text-secondary);
  font-size: var(--font-sm);
  font-weight: var(--weight-semibold);
  height: 44px;
}

.device-table :deep(.el-table__body td.el-table__cell) {
  font-size: var(--font-sm);
  color: var(--text-primary);
  padding: var(--space-3) 0;
}

.device-table :deep(.el-table__cell) {
  padding: var(--space-3) 0;
}

.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

/* ===== 行操作分组 ===== */
.row-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  white-space: nowrap;
}

.row-actions__sep {
  width: 1px;
  height: 14px;
  background: var(--border-base);
  flex: none;
}

.btn-danger-link { color: var(--color-danger); }

.btn-danger-link:hover {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

/* ===== 表单 ===== */
.device-form { font-size: var(--font-base); }

.device-form :deep(.el-form-item__label) {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  padding-right: var(--space-3);
}

.device-form :deep(.el-form-item) { margin-bottom: var(--space-4); }

.form-section-title {
  font-size: var(--font-sm);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
  margin: var(--space-2) 0 var(--space-3);
  padding-left: var(--space-2);
  border-left: 3px solid var(--color-brand);
}

.register-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-bottom: var(--space-2);
  flex-wrap: wrap;
}
</style>
