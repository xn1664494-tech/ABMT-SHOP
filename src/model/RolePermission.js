const mongoose = require('mongoose');

const rolePermissionSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    // sections: { [section]: ['view','create','update','delete','export'] | ['*'] | '*' }
    sections: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true },
);

module.exports =
  mongoose.models.RolePermission || mongoose.model('RolePermission', rolePermissionSchema);
